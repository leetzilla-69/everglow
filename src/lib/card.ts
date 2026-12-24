import QRCode from "qrcode";
import type { Shutter } from "@/components/scene/Stage";
import { EVENTS, spaceTitle, type EventId } from "@/lib/events";
import { formatInZone } from "@/lib/time";
import { asset } from "./supabase";

export const DISPLAY = '"Brygada 1918 Variable", Georgia, serif';
export const SANS = '"Schibsted Grotesk Variable", system-ui, sans-serif';

export function wrapText(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/(?<=\s)/)) {
      if (g.measureText((line + word).trimEnd()).width <= width) { line += word; continue; }
      if (line) lines.push(line.trimEnd());
      line = word;
      // Long unbroken strings and scripts without spaces are split by character.
      while (g.measureText(line).width > width) {
        const chars = Array.from(line); let n = chars.length;
        while (n > 1 && g.measureText(chars.slice(0, n).join("")).width > width) n--;
        lines.push(chars.slice(0, n).join("")); line = chars.slice(n).join("");
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

type Info = { event: EventId; recipientName: string; greeting: string; unlockAt: string; timezone: string; anytime: boolean; url: string };
/** Draws the invitation: a photograph of the live scene, the greeting and a code to scan. */
export async function drawInvitation(shutter: Shutter | null, info: Info, format: "story" | "square"): Promise<Blob> {
  const W = 1080, H = format === "story" ? 1920 : 1080;
  await Promise.all([document.fonts.load(`500 90px ${DISPLAY}`), document.fonts.load(`500 30px ${SANS}`)]);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const picH = format === "story" ? 1330 : 1080;
  if (shutter) g.drawImage(shutter(W, picH), 0, 0);
  else { const i = await load(asset(`scenes/${info.event}.jpg`)), s = Math.max(W / i.width, picH / i.height); g.drawImage(i, (W - i.width * s) / 2, (picH - i.height * s) / 2, i.width * s, i.height * s); }
  const top = format === "story" ? 860 : 420, fade = g.createLinearGradient(0, top, 0, picH);
  fade.addColorStop(0, "rgba(6,10,24,0)"); fade.addColorStop(0.75, "rgba(6,10,24,.92)"); fade.addColorStop(1, "#060a18");
  g.fillStyle = fade; g.fillRect(0, top, W, picH - top); g.fillStyle = "#060a18"; g.fillRect(0, picH - 1, W, H - picH + 1);

  const qr = 210, pad = 76, textW = W - pad * 2;
  const qrY = H - pad - qr - (format === "story" ? 130 : 0);
  g.textBaseline = "alphabetic"; g.fillStyle = "#e3eaf7";
  let size = format === "story" ? 112 : 88, title: string[];
  do { g.font = `500 ${size}px ${DISPLAY}`; title = wrapText(g, spaceTitle(info.event, info.recipientName), textW); size -= 6; } while (title.length > 2 && size > 48);
  g.font = `400 38px ${SANS}`; const greet = wrapText(g, info.greeting.slice(0, 400), textW).slice(0, format === "story" ? 3 : 2);
  let y = qrY - 56 - greet.length * 52 - title.length * (size + 14);
  g.font = `500 ${size + 6}px ${DISPLAY}`; for (const l of title) { y += size + 14; g.fillText(l, pad - 4, y); }
  y += 22; g.font = `400 38px ${SANS}`; g.fillStyle = "#c4cee3"; for (const l of greet) { y += 52; g.fillText(l, pad, y); }

  const code = document.createElement("canvas");
  await QRCode.toCanvas(code, info.url, { width: qr, margin: 2, color: { dark: "#1b1208", light: "#f3e9d6" }, errorCorrectionLevel: "M" });
  g.drawImage(code, pad, qrY, qr, qr);
  g.fillStyle = "#ffc27a"; g.font = `600 36px ${SANS}`; g.fillText(`Leave a ${EVENTS[info.event].gift}`, pad + qr + 36, qrY + 58);
  g.fillStyle = "#c4cee3"; g.font = `400 30px ${SANS}`;
  wrapText(g, info.anytime ? `Only ${info.recipientName} can open it` : `Sealed until ${formatInZone(info.unlockAt, info.timezone)}`, textW - qr - 36).slice(0, 2).forEach((l, i) => g.fillText(l, pad + qr + 36, qrY + 108 + i * 40));
  g.fillStyle = "#e3eaf7"; g.font = `500 26px ${SANS}`; g.fillText(info.url.replace(/^https?:\/\//, ""), pad + qr + 36, qrY + qr - 8, textW - qr - 36);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The card could not be drawn."))), "image/png"));
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
