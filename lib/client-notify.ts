export const CLIENT_PORTAL_URL = "https://jadelrablaw.vercel.app/client-inquiry";

export function buildPortalUrl(fileCode?: string | null): string {
  const code = fileCode?.trim();
  if (!code) return CLIENT_PORTAL_URL;
  return `${CLIENT_PORTAL_URL}?code=${encodeURIComponent(code)}`;
}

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
  const url = buildPortalUrl(params.fileCode);
  const lines: string[] = [
    `تحية طيبة أ/ ${name}،`,
    `نحيطكم علماً بتسجيل تحديث جديد على ملفكم (ترحيل جلسة / قرار)${params.caseNumber ? ` — دعوى رقم ${params.caseNumber}` : ""}.`,
    `للاطلاع على القرار وموعد الجلسة القادمة والمطلوب اضغط على الرابط التالي:`,
    url,
  ];
  if (params.fileCode) {
    lines.push(`(كود الملف مُعبأ تلقائياً؛ أدخل رقم هاتفك المسجل لدينا واضغط استعلام).`);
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
  const url = buildPortalUrl(params.fileCode);
  const lines: string[] = [
    `تحية طيبة أ/ ${name}،`,
    `نحيطكم علماً بتسجيل تحديث جديد على ملفكم${params.caseNumber ? ` — دعوى رقم ${params.caseNumber}` : ""}.`,
    `للاطلاع على التفاصيل عبر بوابة العميل اضغط على الرابط التالي:`,
    url,
  ];
  if (params.fileCode) {
    lines.push(`(كود الملف مُعبأ تلقائياً؛ أدخل رقم هاتفك المسجل لدينا واضغط استعلام).`);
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
  const url = buildPortalUrl(params.fileCode);
  const lines: string[] = [
    `تحية طيبة أ/ ${name}،`,
    `تم الرد على استفساركم عبر بوابة العميل${params.referenceCode ? ` (مرجع ${params.referenceCode})` : ""}.`,
    `للاطلاع على الرد اضغط على الرابط التالي:`,
    url,
  ];
  if (params.fileCode) {
    lines.push(`(كود الملف مُعبأ تلقائياً؛ أدخل رقم هاتفك المسجل لدينا واضغط استعلام).`);
  }
  return lines.join("\n");
}
