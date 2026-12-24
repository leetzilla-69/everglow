import { PDFDocument } from "pdf-lib";
import { api } from "./api";
import { DISPLAY, SANS, wrapText } from "./card";
import { EVENTS, spaceTitle, type EventId } from "./events";
import { asset } from "./supabase";
import { formatDay } from "./time";
import type { OpenedGift } from "./types";

const W = 1240, H = 1748, M = 130; // A5 at 210 dpi
type G = CanvasRenderingContext2D;
const image = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };

function sheet(): [HTMLCanvasElement, G] {
  const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d")!;
  g.fillStyle = "#f7efe0"; g.fillRect(0, 0, W, H); g.fillStyle = "#33241a"; g.textBaseline = "alphabetic"; return [c, g];
}

/** Pages are drawn with the browser's own text engine, so every script and emoji prints correctly. */
export async function buildBook(info: { event: EventId; recipientName: string; unlockAt: string; timezone: string; anytime: boolean }, gifts: OpenedGift[], progress: (n: number) => void): Promise<Blob> {
  await Promise.all([`500 40px ${DISPLAY}`, `400 40px ${DISPLAY}`, `400 30px ${SANS}`, `400 80px "La Belle Aurore"`].map((f) => document.fonts.load(f)));
  const pdf = await PDFDocument.create(), title = spaceTitle(info.event, info.recipientName);
  pdf.setTitle(title); pdf.setCreator("Everglow");
  const add = async (c: HTMLCanvasElement) => {
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("page"))), "image/jpeg", 0.9));
    const p = pdf.addPage([419.53, 595.28]); p.drawImage(await pdf.embedJpg(await blob.arrayBuffer()), { x: 0, y: 0, width: 419.53, height: 595.28 });
  };
  {
    const [c, g] = sheet(), pic = await image(asset(`scenes/${info.event}.jpg`)), k = Math.max(W / pic.width, H / pic.height);
    g.drawImage(pic, (W - pic.width * k) / 2, (H - pic.height * k) / 2, pic.width * k, pic.height * k);
    const f = g.createLinearGradient(0, H * 0.55, 0, H); f.addColorStop(0, "rgba(6,10,24,0)"); f.addColorStop(0.7, "rgba(6,10,24,.92)"); g.fillStyle = f; g.fillRect(0, 0, W, H);
    g.fillStyle = "#e3eaf7"; g.font = `500 118px ${DISPLAY}`; const l = wrapText(g, title, W - M * 2); let y = H - 260 - (l.length - 1) * 122; for (const t of l) { g.fillText(t, M, y); y += 122; }
    g.font = `400 38px ${SANS}`; g.fillStyle = "#ffc27a"; g.fillText(`${gifts.length} ${gifts.length === 1 ? EVENTS[info.event].gift : EVENTS[info.event].gifts}${info.anytime ? "" : `, opened ${formatDay(info.unlockAt, info.timezone)}`}`, M, H - 150);
    await add(c);
  }
  let page = 1;
  for (const [i, gift] of gifts.entries()) {
    progress(i + 1);
    let [c, g] = sheet(), y = M;
    const turn = async () => { g.font = `400 26px ${SANS}`; g.fillStyle = "#8b7763"; g.textAlign = "center"; g.fillText(String(page++), W / 2, H - 62); await add(c); [c, g] = sheet(); y = M; };
    if (gift.imagePath) {
      try {
        const url = URL.createObjectURL(await api.picture(gift.imagePath)), pic = await image(url), k = Math.min((W - M * 2 - 40) / pic.width, 760 / pic.height), w = pic.width * k, h = pic.height * k;
        g.shadowColor = "rgba(60,35,15,.3)"; g.shadowBlur = 26; g.shadowOffsetY = 8; g.fillStyle = "#fff"; g.fillRect((W - w) / 2 - 20, y, w + 40, h + 78); g.shadowColor = "transparent"; g.drawImage(pic, (W - w) / 2, y + 20, w, h); y += h + 150; URL.revokeObjectURL(url);
      } catch { /* The message still prints if its picture can't be read. */ }
    }
    const block = async (text: string, font: string, color: string, step: number, x = M) => {
      g.font = font; const rtl = /[\u0590-\u08ff]/.test(text);
      for (const l of wrapText(g, text, W - M - x)) {
        if (y + step > H - 130) await turn();
        g.font = font; g.fillStyle = color; g.textAlign = rtl ? "right" : "left"; g.fillText(l, rtl ? W - M : x, (y += step));
      }
    };
    await block(gift.message, `400 42px ${DISPLAY}`, "#33241a", 66);
    y += 34; await block(gift.from ?? "From someone who’d rather not say", gift.from ? `400 84px "La Belle Aurore", ${DISPLAY}` : `italic 400 42px ${DISPLAY}`, "#33241a", 92);
    y += 4; await block(`Left on ${formatDay(gift.createdAt)}`, `400 28px ${SANS}`, "#8b7763", 44);
    if (gift.reply) { y += 40; await block("My reply", `600 28px ${SANS}`, "#a3182a", 40, M + 40); await block(gift.reply, `400 34px ${DISPLAY}`, "#33241a", 52, M + 40); }
    await turn();
  }
  return new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" });
}
