import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Linking, Modal, Pressable, ScrollView, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Field, DateField, SelectField } from "@/components/form-fields";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useOfflineSync } from "@/hooks/use-offline-sync";
import { queueSessionDecision } from "@/lib/office-actions";
import { shiftDateKey, todayKey, type RollItem } from "@/lib/office-roll";
import { buildSessionWhatsAppMessage, buildWhatsAppUrl } from "@/lib/client-notify";

const STATUSES = ["مؤجلة", "حكم", "حجز للحكم", "مشطوبة", "موقوفة", "شطب جزئي"];
const QUICK_PRESETS = [
  { days: 7, label: "أسبوع" },
  { days: 14, label: "أسبوعان" },
  { days: 30, label: "شهر" },
  { days: 60, label: "شهران" },
] as const;

export function SessionDecisionModal({
  visible,
  onClose,
  officeId,
  item,
  onSubmitted,
}: {
  visible: boolean;
  onClose: () => void;
  officeId: string;
  item: RollItem | null;
  onSubmitted?: () => void;
}) {
  const colors = useColors();
  const offline = useOfflineSync(officeId);
  const [decision, setDecision] = useState("");
  const [caseStatus, setCaseStatus] = useState("مؤجلة");
  const [nextDate, setNextDate] = useState("");
  const [requiredAction, setRequiredAction] = useState("");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState("");
  const [savedNotifyUrl, setSavedNotifyUrl] = useState<string | null>(null);

  useEffect(() => {
    if (visible && item) {
      setDecision(item.session.decision ?? "");
      setCaseStatus(item.session.case_status || "مؤجلة");
      setNextDate(shiftDateKey(todayKey(), 30));
      setRequiredAction(item.session.required_action ?? "");
      setNotes("");
      setPhoto(null);
      setError("");
      setDone("");
      setSavedNotifyUrl(null);
    }
  }, [visible, item]);

  const pickPhoto = async () => {
    setError("");
    setPhotoBusy(true);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      let result;
      if (perm.granted) {
        result = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.5 });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.5 });
      }
      if (!result.canceled && result.assets?.[0]?.base64) {
        setPhoto(`data:image/jpeg;base64,${result.assets[0].base64}`);
      }
    } catch {
      try {
        const result = await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.5 });
        if (!result.canceled && result.assets?.[0]?.base64) setPhoto(`data:image/jpeg;base64,${result.assets[0].base64}`);
      } catch {
        setError("تعذر فتح الكاميرا أو الصور على هذا الجهاز.");
      }
    } finally {
      setPhotoBusy(false);
    }
  };

  const submit = async () => {
    if (!item) return;
    if (!decision.trim()) return setError("أدخل قرار الجلسة أولًا.");
    if (!nextDate) return setError("اختر تاريخ الجلسة القادمة.");
    setSaving(true);
    setError("");
    setDone("");
    try {
      await queueSessionDecision(officeId, {
        sessionId: item.session.id,
        caseId: item.session.case_id,
        decision: decision.trim(),
        caseStatus,
        nextDate,
        requiredAction: requiredAction.trim(),
        courtName: item.court,
        circuit: item.circuit,
        notes: notes.trim(),
        attachment: photo,
      });

      const msg = buildSessionWhatsAppMessage({
        clientName: item.case?.client_name,
        fileCode: item.case?.main_file_code || item.case?.case_code,
        caseNumber: item.case?.case_number ? `${item.case.case_number}${item.case.case_year ? `/${item.case.case_year}` : ""}` : null,
        courtName: item.court,
        decision: decision.trim(),
        nextDate,
        requiredAction: requiredAction.trim() || null,
      });
      const waUrl = buildWhatsAppUrl(item.case?.client_phone, msg);
      setSavedNotifyUrl(waUrl);
      setDone(
        offline.isOnline
          ? "تم حفظ القرار وترحيل الجلسة في قيد مباشرةً ✓"
          : "تم الحفظ محلياً؛ سيتم الترحيل تلقائياً عند عودة الاتصال ✓",
      );
      onSubmitted?.();
      if (!waUrl) {
        setTimeout(() => onClose(), 700);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حفظ القرار والترحيل.");
    } finally {
      setSaving(false);
    }
  };

  const c = item?.case;
  const baseDate = todayKey();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#0009", justifyContent: "flex-end" }}>
        <View style={{ maxHeight: "94%", backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, direction: "rtl" }}>
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-xl font-bold text-foreground">إثبات القرار والترحيل</Text>
            <Pressable onPress={onClose} style={{ padding: 6 }}>
              <IconSymbol name="xmark" size={22} color={colors.muted} />
            </Pressable>
          </View>

          {item ? (
            <View className="rounded-2xl p-3 mb-4" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <Text className="text-sm font-bold text-foreground">رقم الرول: {item.rollNumber} · {c?.client_name || "بدون اسم"}</Text>
              <Text className="text-xs text-muted mt-1">القضية: {c?.case_number || c?.case_code || "غير مسجل"}{c?.case_year ? ` / ${c.case_year}` : ""}</Text>
              <Text className="text-xs text-muted mt-1">{item.court} · {item.circuit} · {item.session.session_date}</Text>
            </View>
          ) : null}

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
            <Field label="قرار الجلسة *" value={decision} onChangeText={setDecision} placeholder="مثال: حجز للحكم / تأجيل لجلسة / شطب" multiline />
            <SelectField label="حالة الجلسة" value={caseStatus} options={STATUSES} onChange={setCaseStatus} />
            <DateField label="تاريخ الجلسة القادمة *" value={nextDate} onChange={setNextDate} />
            <View className="flex-row mb-4" style={{ gap: 6 }}>
              {QUICK_PRESETS.map((p) => {
                const target = shiftDateKey(baseDate, p.days);
                const selected = nextDate === target;
                return (
                  <Pressable
                    key={p.days}
                    onPress={() => setNextDate(target)}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 10,
                      alignItems: "center",
                      backgroundColor: selected ? colors.primary : colors.surface,
                      borderWidth: 1,
                      borderColor: selected ? colors.primary : colors.border,
                    }}
                  >
                    <Text className="text-xs font-bold" style={{ color: selected ? colors.surface : colors.foreground }}>
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Field label="المطلوب في الجلسة القادمة" value={requiredAction} onChangeText={setRequiredAction} placeholder="مثال: تقديم مذكرة / إحضار أصل العقد" />
            <Field label="ملاحظات" value={notes} onChangeText={setNotes} placeholder="ملاحظة مختصرة (اختياري)" />

            <View className="mb-4">
              <Text className="text-sm font-bold text-foreground mb-2">صورة الرول (اختياري)</Text>
              {photo ? (
                <View className="rounded-2xl overflow-hidden" style={{ borderWidth: 1, borderColor: colors.border }}>
                  <Image source={{ uri: photo }} style={{ width: "100%", height: 180 }} resizeMode="cover" />
                  <Pressable onPress={() => setPhoto(null)} className="py-2 items-center" style={{ backgroundColor: colors.surface }}>
                    <Text className="text-xs font-bold" style={{ color: colors.error }}>إزالة الصورة</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable onPress={pickPhoto} disabled={photoBusy} className="rounded-2xl py-4 items-center flex-row justify-center" style={{ backgroundColor: colors.background, borderWidth: 1, borderStyle: "dashed", borderColor: colors.primary }}>
                  {photoBusy ? <ActivityIndicator color={colors.primary} /> : <><IconSymbol name="camera.fill" size={20} color={colors.primary} /><Text className="text-sm font-bold mr-2" style={{ color: colors.primary }}>التقاط صورة الرول</Text></>}
                </Pressable>
              )}
            </View>

            {error ? <Text className="text-sm mb-3" style={{ color: colors.error }}>{error}</Text> : null}
            {done ? <Text className="text-sm font-bold mb-3" style={{ color: colors.success }}>{done}</Text> : null}
          </ScrollView>

          {savedNotifyUrl ? (
            <View style={{ gap: 8 }}>
              <Pressable
                onPress={() => Linking.openURL(savedNotifyUrl)}
                style={{ backgroundColor: "#16A34A", borderRadius: 16, paddingVertical: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 }}
              >
                <IconSymbol name="message.fill" size={20} color="#fff" />
                <Text className="text-base font-bold" style={{ color: "#fff" }}>تنبيه العميل عبر واتساب الآن</Text>
              </Pressable>
              <Pressable onPress={onClose} style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingVertical: 12, alignItems: "center" }}>
                <Text className="text-sm font-bold text-foreground">إغلاق</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={submit} disabled={saving} style={{ backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 15, alignItems: "center", opacity: saving ? 0.6 : 1 }}>
              {saving ? <ActivityIndicator color={colors.background} /> : <Text className="text-base font-bold" style={{ color: colors.background }}>تأكيد القرار والترحيل</Text>}
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}
