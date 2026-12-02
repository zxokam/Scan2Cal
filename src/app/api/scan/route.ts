import { NextResponse } from "next/server";
import {
  ALLOWED_MIME,
  MAX_IMAGES_PER_SCAN,
  MAX_PDF_BYTES,
  MAX_IMAGE_BYTES,
  MAX_PDF_PAGES,
  RATE_LIMIT,
} from "@/config";
import { scanDocuments, IlmuApiError } from "@/services/ilmu";
import { parseScanResponse } from "@/utils/aiValidation";
import { rateLimit, clientKey } from "@/utils/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 120;

interface ScanBody {
  documents?: { dataUrl?: string; mimeType?: string; name?: string }[];
  language?: string;
  timezone?: string;
}

const DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp));base64,[A-Za-z0-9+/=]+$/;

export async function POST(req: Request) {
  // ── Rate limit ──
  const rl = rateLimit(`scan:${clientKey(req)}`, RATE_LIMIT.scan.limit, RATE_LIMIT.scan.windowMs);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many scans. Please wait a minute before trying again." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)) } }
    );
  }

  // ── Parse body with size guard ──
  // Content-length is client-controlled and absent under chunked encoding;
  // measure the actual body size instead.
  const rawBody = await req.text();
  if (rawBody.length > 26 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Upload too large. Keep the total under 25 MB." },
      { status: 413 }
    );
  }

  let body: ScanBody;
  try {
    body = JSON.parse(rawBody) as ScanBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const rawDocs = body.documents;
  if (!Array.isArray(rawDocs) || rawDocs.length === 0) {
    return NextResponse.json({ error: "No documents were provided." }, { status: 400 });
  }
  if (rawDocs.length > MAX_IMAGES_PER_SCAN) {
    return NextResponse.json(
      { error: `Too many files. Maximum ${MAX_IMAGES_PER_SCAN} images per scan.` },
      { status: 400 }
    );
  }

  // PDFs are converted to images client-side (pdf.js); only images reach this
  // endpoint, which keeps payloads bounded and server memory low.
  const docs: { dataUrl: string; mimeType: string; name: string }[] = [];
  for (const d of rawDocs) {
    const dataUrl = typeof d.dataUrl === "string" ? d.dataUrl : "";
    const mime = typeof d.mimeType === "string" ? d.mimeType : "";
    if (!DATA_URL_RE.test(dataUrl)) {
      return NextResponse.json(
        { error: "Only JPG, PNG and WEBP images are accepted (PDFs are converted automatically)." },
        { status: 400 }
      );
    }
    if (!ALLOWED_MIME.includes(mime)) {
      return NextResponse.json({ error: `Unsupported file type: ${mime}` }, { status: 400 });
    }
    const base64 = dataUrl.split(",")[1] ?? "";
    const sizeBytes = Math.floor(base64.length * 0.75);
    if (sizeBytes > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: `"${d.name ?? "image"}" is too large (max 15 MB per image).` },
        { status: 413 }
      );
    }
    docs.push({ dataUrl, mimeType: mime, name: typeof d.name === "string" ? d.name.slice(0, 120) : "image" });
  }

  const language = body.language === "ms" ? "ms" : "en";
  const timezone = typeof body.timezone === "string" && /^[A-Za-z_\/+-]+$/.test(body.timezone)
    ? body.timezone
    : "Asia/Kuala_Lumpur";
  const todayDate = new Date().toISOString().slice(0, 10);

  // ── Call ILMU Vision ──
  try {
    const content = await scanDocuments(docs, { language, timezone, todayDate });
    const result = parseScanResponse(content);
    if (result.events.length === 0) {
      return NextResponse.json(
        {
          error:
            "No events could be read from this document. Try a sharper photo with better lighting, or crop closer to the timetable.",
          events: [],
        },
        { status: 422 }
      );
    }
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof IlmuApiError) {
      return NextResponse.json(
        { error: err.message, retryable: err.retryable },
        { status: err.status >= 500 ? 502 : err.status }
      );
    }
    const message = err instanceof Error ? err.message : "Scanning failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
