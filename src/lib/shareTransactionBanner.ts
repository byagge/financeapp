/** Draw a share banner (check + amount + type + date/rate) and share as PNG + text. */

function drawCheck(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#22C55E";
  ctx.fill();

  ctx.beginPath();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = Math.max(6, r * 0.14);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.moveTo(cx - r * 0.38, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.08, cy + r * 0.32);
  ctx.lineTo(cx + r * 0.42, cy - r * 0.28);
  ctx.stroke();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMetaRow(
  ctx: CanvasRenderingContext2D,
  label: string,
  value: string,
  y: number,
  canvasW: number
) {
  const padX = 136;

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.42)";
  ctx.font = "500 28px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.fillText(label, padX, y);

  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.font = "600 30px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.fillText(value, canvasW - padX, y, canvasW - padX * 2 - 160);
}

function drawBanner(opts: {
  amount: string;
  typeLabel: string;
  dateLabel: string;
  rateLabel?: string | null;
  dateMetaLabel: string;
  rateMetaLabel: string;
}): HTMLCanvasElement {
  const w = 1080;
  const h = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, "#0B0B0B");
  grad.addColorStop(0.55, "#12141A");
  grad.addColorStop(1, "#1A1030");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft pattern accents
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  for (let i = 0; i < 14; i++) {
    const x = 80 + (i % 7) * 140;
    const y = 90 + Math.floor(i / 7) * 160;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 18, y + 42);
    ctx.lineTo(x, y + 30);
    ctx.lineTo(x - 18, y + 42);
    ctx.closePath();
    ctx.fill();
  }

  drawCheck(ctx, w / 2, 300, 100);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 88px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const amountY = opts.typeLabel?.trim() ? 500 : 540;
  ctx.fillText(opts.amount, w / 2, amountY, w - 120);

  if (opts.typeLabel?.trim()) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "600 44px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(opts.typeLabel, w / 2, 590, w - 120);
  }

  // Meta card: date (+ rate when foreign currency)
  const hasRate = Boolean(opts.rateLabel);
  const cardX = 88;
  const cardY = 700;
  const cardW = w - cardX * 2;
  const cardH = hasRate ? 200 : 128;

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const dateY = hasRate ? cardY + 58 : cardY + cardH / 2;
  drawMetaRow(ctx, opts.dateMetaLabel, opts.dateLabel, dateY, w);

  if (hasRate && opts.rateLabel) {
    ctx.beginPath();
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1.5;
    ctx.moveTo(cardX + 48, cardY + cardH / 2);
    ctx.lineTo(cardX + cardW - 48, cardY + cardH / 2);
    ctx.stroke();

    drawMetaRow(ctx, opts.rateMetaLabel, opts.rateLabel, cardY + 142, w);
  }

  return canvas;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob"))),
      "image/png"
    );
  });
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function shareTransactionBanner(opts: {
  amount: string;
  typeLabel: string;
  dateLabel: string;
  rateLabel?: string | null;
  dateMetaLabel?: string;
  rateMetaLabel?: string;
  text: string;
  title: string;
  fileName?: string;
}) {
  const canvas = drawBanner({
    amount: opts.amount,
    typeLabel: opts.typeLabel,
    dateLabel: opts.dateLabel,
    rateLabel: opts.rateLabel,
    dateMetaLabel: opts.dateMetaLabel || "Дата",
    rateMetaLabel: opts.rateMetaLabel || "Курс",
  });
  const blob = await canvasToPngBlob(canvas);
  const fileName = opts.fileName || "transaction.png";
  const file = new File([blob], fileName, { type: "image/png" });

  const withFiles: ShareData = {
    files: [file],
    title: opts.title,
    text: opts.text,
  };
  const textOnly: ShareData = {
    title: opts.title,
    text: opts.text,
  };

  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share(withFiles);
      return;
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") return;
  }

  try {
    if (navigator.share) {
      await navigator.share(textOnly);
      downloadBlob(blob, fileName);
      return;
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") return;
  }

  try {
    await navigator.clipboard.writeText(opts.text);
  } catch {
    /* ignore */
  }
  downloadBlob(blob, fileName);
}
