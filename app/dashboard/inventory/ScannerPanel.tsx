"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { scanSerial, type ScanResult } from "./_actions";
import type { InventoryItemRow } from "./types";
import CheckoutRecipientField from "./CheckoutRecipientField";
import { hasCheckoutRecipient, type CheckoutCadet, type CheckoutRecipient } from "@/lib/inventory-recipient";
import { serialFromScan } from "@/lib/serial";

/* =====================================================================
   In-app QR scanner
   ---------------------------------------------------------------------
   Two decoders, picked at runtime:

   - BarcodeDetector, where the browser has it (Chrome, Edge, Android
     WebView). Hardware-accelerated, decodes off the video frame with no
     JS in the hot path.
   - jsQR otherwise (Safari/iOS, Firefox), loaded lazily so its ~90KB
     never lands in the bundle for the browsers that don't need it.

   And a third input that is not a decoder at all: a text box. Half the
   supply work happens at a desktop with no camera, and a keyboard-wedge
   barcode gun types into a focused field like a keyboard — both are
   served by the same box, so it is not a fallback, it's a first-class
   way in.

   MODES matter more than they look. Scanning to *look up* and scanning
   to *issue thirty berets to a flight* are different jobs; the second
   one is why the mode is sticky and the holder name is typed once
   instead of per item.
===================================================================== */

type Mode = "view" | "check_in" | "check_out";

type LogEntry = {
  key: string;
  at: number;
  serial: string;
  label: string;
  detail: string;
  tone: "ok" | "warn" | "error";
  href?: string;
};

/** How long the same serial is ignored after a successful scan. */
const REPEAT_WINDOW_MS = 3500;

/** Decode attempts per second in the jsQR path. Higher just burns battery. */
const DECODE_INTERVAL_MS = 180;

type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> };
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

function getBarcodeDetector(): BarcodeDetectorCtor | null {
  const ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return typeof ctor === "function" ? ctor : null;
}

export default function ScannerPanel({
  canEdit,
  roster,
  onItemChanged,
  onClose
}: {
  canEdit: boolean;
  roster: CheckoutCadet[];
  onItemChanged: (item: InventoryItemRow) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>("view");
  const [recipient, setRecipient] = useState<CheckoutRecipient | null>(null);
  const [returnCondition, setReturnCondition] = useState("ready");
  const [manual, setManual] = useState("");
  const [cameraState, setCameraState] = useState<"idle" | "starting" | "live" | "error">("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDecodeRef = useRef(0);
  const recentRef = useRef<Map<string, number>>(new Map());

  // The decode loop is started once and reads these through refs; without
  // that it would close over the mode and holder from the render that
  // started the camera and quietly keep using stale values all session.
  const modeRef = useRef(mode);
  const recipientRef = useRef(recipient);
  const returnConditionRef = useRef(returnCondition);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    recipientRef.current = recipient;
  }, [recipient]);
  useEffect(() => {
    returnConditionRef.current = returnCondition;
  }, [returnCondition]);

  const pushLog = useCallback((entry: Omit<LogEntry, "key" | "at">) => {
    setLog((prev) => [{ ...entry, key: `${Date.now()}-${Math.random()}`, at: Date.now() }, ...prev].slice(0, 25));
  }, []);

  const submitCode = useCallback(
    async (rawCode: string, source: "camera" | "manual") => {
      const serial = serialFromScan(rawCode);

      if (!serial) {
        pushLog({
          serial: rawCode.slice(0, 40),
          label: "Not a unit label",
          detail: source === "camera" ? "That code isn't one of ours." : "That doesn't look like a serial number.",
          tone: "error"
        });
        return;
      }

      // Camera scans repeat every frame; a gun can double-fire. Either
      // way, re-submitting the same tag seconds apart is never intent.
      const last = recentRef.current.get(serial);
      if (source === "camera" && last && Date.now() - last < REPEAT_WINDOW_MS) return;
      recentRef.current.set(serial, Date.now());

      const activeMode = modeRef.current;
      const activeRecipient = recipientRef.current;

      setBusy(true);
      try {
        const damaged = returnConditionRef.current === "attention";
        const result: ScanResult = await scanSerial(serial, activeMode, activeRecipient, damaged);

        if (!result.ok) {
          pushLog({
            serial,
            label: serial,
            detail: result.reason === "stock" ? result.error :
              result.reason === "unknown-serial" ? "No item has this serial." : "Not a usable serial number.",
            tone: "error"
          });
          if (navigator.vibrate) navigator.vibrate([60, 50, 60]);
          return;
        }

        onItemChanged(result.item);
        pushLog({
          serial,
          label: result.item.name,
          detail:
            result.action === "checked_out"
              ? `Checked out to ${result.item.assignedTo ?? "—"}`
              : result.action === "checked_in"
                ? damaged ? "Checked in · needs attention" : "Checked in"
                : describeCurrent(result.item),
          href: result.item.quantity > 1
            ? `/dashboard/inventory/item/${encodeURIComponent(result.item.serial)}`
            : undefined,
          tone: result.action === "manage_stock" ? "warn" : "ok"
        });
        if (navigator.vibrate) navigator.vibrate(35);
      } catch (e) {
        pushLog({
          serial,
          label: serial,
          detail: e instanceof Error ? e.message : "That didn't save.",
          tone: "error"
        });
      } finally {
        setBusy(false);
      }
    },
    [onItemChanged, pushLog]
  );

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraState("idle");
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setCameraState("starting");

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("error");
      setCameraError("This browser can't open a camera. Type the serial number instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        // The rear camera on a phone; ignored on a laptop, which has one.
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      video.srcObject = stream;
      video.setAttribute("playsinline", "true"); // iOS won't inline-play without it
      await video.play();
      setCameraState("live");

      const Detector = getBarcodeDetector();
      const detector = Detector ? new Detector({ formats: ["qr_code"] }) : null;
      let jsQr: typeof import("jsqr").default | null = null;
      if (!detector) {
        jsQr = (await import("jsqr")).default;
      }

      const tick = async () => {
        // stopCamera nulls the stream, and this is the only reliable
        // place to notice. Without the guard, a stop that lands while an
        // async decode is in flight lets the frame that decode already
        // scheduled restart the loop after cleanup ran — an rAF loop
        // with no owner, running until the tab closes.
        if (!streamRef.current) return;

        rafRef.current = requestAnimationFrame(() => void tick());

        const now = Date.now();
        if (now - lastDecodeRef.current < DECODE_INTERVAL_MS) return;
        lastDecodeRef.current = now;

        const el = videoRef.current;
        if (!el || el.readyState < 2 || el.videoWidth === 0) return;

        try {
          if (detector) {
            const codes = await detector.detect(el);
            if (codes.length > 0 && codes[0].rawValue) await submitCode(codes[0].rawValue, "camera");
            return;
          }

          const canvas = canvasRef.current;
          const ctx = canvas?.getContext("2d", { willReadFrequently: true });
          if (!canvas || !ctx || !jsQr) return;

          // Decode at a fixed 480px width regardless of camera
          // resolution: getImageData on a full 1280x720 frame six times a
          // second is what makes a phone hot, and a QR code that fills a
          // reasonable part of the frame survives the downscale fine.
          const scale = Math.min(1, 480 / el.videoWidth);
          canvas.width = Math.round(el.videoWidth * scale);
          canvas.height = Math.round(el.videoHeight * scale);
          ctx.drawImage(el, 0, 0, canvas.width, canvas.height);

          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const found = jsQr(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
          if (found?.data) await submitCode(found.data, "camera");
        } catch {
          // A dropped frame is not worth surfacing; the next one is
          // 180ms away.
        }
      };

      void tick();
    } catch (e) {
      setCameraState("error");
      setCameraError(
        e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError")
          ? "Camera access was blocked. Allow it in your browser's site settings, or type the serial number below."
          : "Couldn't start the camera. Type the serial number below instead."
      );
    }
  }, [submitCode]);

  // Release the camera on unmount. A stream left running keeps the
  // phone's capture LED on and drains the battery well after the cadet
  // has moved on to another page.
  useEffect(() => stopCamera, [stopCamera]);

  const needsHolder = mode === "check_out" && !hasCheckoutRecipient(recipient);

  return (
    <section className="scan" aria-label="Scan a QR label">
      <header className="scan__head">
        <div>
          <h2 className="scan__title">
            <i className="fa-solid fa-qrcode" aria-hidden="true" /> Scan
          </h2>
          <p className="scan__hint">
            Point the camera at a label, or type a serial number. A barcode scanner typed into the box works too.
          </p>
        </div>
        <button className="btn-small" onClick={onClose}>
          Close
        </button>
      </header>

      {canEdit && (
        <div className="scan__modes" role="group" aria-label="What scanning does">
          {(
            [
              ["view", "Look up", "fa-magnifying-glass"],
              ["check_out", "Check out", "fa-arrow-up-from-bracket"],
              ["check_in", "Check in", "fa-arrow-down-to-bracket"]
            ] as const
          ).map(([value, label, icon]) => (
            <button
              key={value}
              type="button"
              className={`scan__mode${mode === value ? " is-active" : ""}`}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              <i className={`fa-solid ${icon}`} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      )}

      {mode === "check_out" && (
        <div className="scan__field">
          <CheckoutRecipientField roster={roster} value={recipient} onChange={setRecipient} />
        </div>
      )}
      {mode === "check_in" && (
        <label className="form-label scan__field">Return condition
          <select className="form-input" value={returnCondition} onChange={(e) => setReturnCondition(e.target.value)}>
            <option value="ready">Ready to issue</option>
            <option value="attention">Needs attention</option>
          </select>
        </label>
      )}

      <div className="scan__stage">
        <video ref={videoRef} className="scan__video" muted playsInline />
        <canvas ref={canvasRef} className="scan__canvas" aria-hidden="true" />

        {cameraState !== "live" && (
          <div className="scan__overlay">
            {cameraState === "starting" ? (
              <p className="scan__overlay-text">Starting camera…</p>
            ) : (
              <>
                <p className="scan__overlay-text">{cameraError ?? "The camera is off."}</p>
                <button className="btn-small btn-small--primary" onClick={() => void startCamera()}>
                  <i className="fa-solid fa-camera" aria-hidden="true" /> Start camera
                </button>
              </>
            )}
          </div>
        )}

        {cameraState === "live" && (
          <>
            <div className="scan__reticle" aria-hidden="true" />
            <button className="btn-small scan__stop" onClick={stopCamera}>
              Stop camera
            </button>
          </>
        )}
      </div>

      <form
        className="scan__manual"
        onSubmit={(e) => {
          e.preventDefault();
          const code = manual.trim();
          if (!code) return;
          setManual("");
          void submitCode(code, "manual");
        }}
      >
        <input
          className="form-input"
          placeholder="Or type / scan a serial number"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          // Barcode guns send Enter; keeping this focused makes the page
          // behave like a dedicated scanning terminal.
          autoFocus
        />
        <button className="btn-small btn-small--primary" disabled={busy || !manual.trim()}>
          {mode === "view" ? "Look up" : mode === "check_out" ? "Check out" : "Check in"}
        </button>
      </form>

      {needsHolder && <p className="scan__warn">Enter a holder for individual tags. For shared stock, scan the label and open Manage copies.</p>}

      {log.length > 0 && (
        <ul className="scan__log">
          {log.map((entry) => (
            <li key={entry.key} className={`scan__entry scan__entry--${entry.tone}`}>
              <span className="scan__entry-name">{entry.label}</span>
              <span className="scan__entry-serial">{entry.serial}</span>
              <span className="scan__entry-detail">
                {entry.detail}
                {entry.href && <> · <Link href={entry.href}>Manage copies</Link></>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function describeCurrent(item: InventoryItemRow): string {
  if (item.quantity > 1 || item.needsAttentionQuantity > 0) {
    return `${item.availableQuantity} available · ${item.checkedOutQuantity} checked out${item.needsAttentionQuantity
      ? ` · ${item.needsAttentionQuantity} need attention` : ""}`;
  }
  if (item.status === "checked_out") return `Out with ${item.assignedTo ?? "someone"}`;
  return `In stock${item.location ? ` — ${item.location}` : ""}`;
}
