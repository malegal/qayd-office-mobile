export const CLIENT_PORTAL_URL = "https://jadelrablaw.vercel.app/client-inquiry";

export function normalizeEgyptWhatsApp(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D+/g, "");
  if (!digits) return null;
  if (digits.startsWith("0020") && digits.length >= 13) return digits.slice(2);
  if (digits.startsWith("20") && digits.length >= 12) return digits;
  if (digits.startsWith("01") && digits.length === 11) return `2${digits}`;
  if (digits.startsWith("1") && digits.length === 10) return `20${digits}`;
  if (digits.length >= 10) return digits;
  return null;
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string | null {
  const normalized = normalizeEgyptWhatsApp(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function buildSessionWhatsAppMessage(params: {
  clientName?: string | null;
  fileCode?: string | null;
  caseNumber?: string | null;
  courtName?: string | null;
  decision?: string | null;
  nextDate?: string | null;
  requiredAction?: string | null;
}): string {
  const name = (params.clientName || "موكلنا الكريم").trim();
  const lines: string[] = [
    `تحية طيبة أ/ ${name}،`,
    `نحيطكم علماً بتحديث جلسة ملفكم${params.courtName ? ` (${params.courtName})` : ""}${params.caseNumber ? ` — دعوى رقم ${params.caseNumber}` : ""}:`,
  ];
  if (params.decision) lines.push(`• القرار: ${params.decision}`);
  if (params.nextDate) lines.push(`• الجلسة القادمة: ${params.nextDate}`);
  if (params.requiredAction) lines.push(`• المطلوب من سيادتكم: ${params.requiredAction}`);
  if (params.fileCode) {
    lines.push(`\nللاطلاع على التفاصيل أو إرسال مستند عبر بوابة العميل:\n${CLIENT_PORTAL_URL}\nكود الملف: ${params.fileCode}`);
  }
  return lines.join("\n");
}

export function buildCaseUpdateWhatsAppMessage(params: {
  clientName?: string | null;
  fileCode?: string | null;
  caseNumber?: string | null;
  updateText: string;
}): string {
  const name = (params.clientName || "موكلنا الكريم").trim();
  const lines: string[] = [
    `تحية طيبة أ/ ${name}،`,
    `نحيطكم علماً بتحديث جديد على ملفكم${params.caseNumber ? ` (دعوى رقم ${params.caseNumber})` : ""}:`,
    params.updateText.trim(),
  ];
  if (params.fileCode) {
    lines.push(`\nلمتابعة الملف عبر بوابة العميل:\n${CLIENT_PORTAL_URL}\nكود الملف: ${params.fileCode}`);
  }
  return lines.join("\n");
}

export function buildPortalReplyWhatsAppMessage(params: {
  clientName?: string | null;
  referenceCode?: string | null;
  fileCode?: string | null;
  replyText: string;
}): string {
  const name = (params.clientName || "موكلنا الكريم").trim();
  const lines: string[] = [
    `تحية طيبة أ/ ${name}،`,
    `رداً على رسالتكم عبر بوابة العميل${params.referenceCode ? ` (مرجع ${params.referenceCode})` : ""}:`,
    params.replyText.trim(),
  ];
  if (params.fileCode) {
    lines.push(`\nرابط البوابة: ${CLIENT_PORTAL_URL}\nكود الملف: ${params.fileCode}`);
  }
  return lines.join("\n");
}
