import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import {
  getPortalAttachmentUrl,
  getPortalSubmissions,
  replyPortalSubmission,
  type PortalSubmissionRow,
} from "@/lib/office-lists";
import { buildPortalReplyWhatsAppMessage, buildWhatsAppUrl } from "@/lib/client-notify";

type FilterMode = "open" | "replied" | "all";

const STATUS_META: Record<string, { label: string; color: string }> = {
  pending: { label: "جديدة", color: "#D97706" },
  in_review: { label: "قيد المراجعة", color: "#0284C7" },
  replied: { label: "تم الرد", color: "#16A34A" },
  closed: { label: "مغلقة", color: "#6B7280" },
};

export default function PortalMessagesScreen() {
  const colors = useColors();
  const [rows, setRows] = useState<PortalSubmissionRow[]>([]);
  const [filter, setFilter] = useState<FilterMode>("open");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [active, setActive] = useState<PortalSubmissionRow | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyStatus, setReplyStatus] = useState<"replied" | "in_review" | "closed">("replied");
  const [saving, setSaving] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  };

  const load = useCallback(async () => {
    setError("");
    try {
      setRows(await getPortalSubmissions());
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل رسائل الموقع. تأكد من تنفيذ صلاحيات بوابة العميل.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(
    () => ({
      open: rows.filter((r) => r.status === "pending" || r.status === "in_review").length,
      replied: rows.filter((r) => r.status === "replied" || r.status === "closed").length,
      all: rows.length,
    }),
    [rows],
  );

  const filtered = useMemo(() => {
    if (filter === "open") return rows.filter((r) => r.status === "pending" || r.status === "in_review");
    if (filter === "replied") return rows.filter((r) => r.status === "replied" || r.status === "closed");
    return rows;
  }, [rows, filter]);

  const openModal = (item: PortalSubmissionRow) => {
    setActive(item);
    setReplyText(item.office_reply || "");
    setReplyStatus(item.status === "closed" ? "closed" : "replied");
  };

  const handleOpenAttachment = async (item: PortalSubmissionRow) => {
    if (!item.attachment_path) return;
    try {
      const url = await getPortalAttachmentUrl(item.attachment_path);
      Linking.openURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر فتح المرفق.");
    }
  };

  const handleSaveReply = async (alsoWhatsApp: boolean) => {
    if (!active) return;
    if (!replyText.trim() && replyStatus === "replied") {
      setError("اكتب نص الرد أولاً.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const updated = await replyPortalSubmission(active.id, replyText.trim(), replyStatus);
      setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setActive(updated);
      showToast("تم حفظ الرد وإرساله لبوابة العميل ✓");

      if (alsoWhatsApp && active.client_phone) {
        const msg = buildPortalReplyWhatsAppMessage({
          clientName: active.client_name,
          referenceCode: active.reference_code,
          fileCode: active.file_code,
          replyText: replyText.trim(),
        });
        const waUrl = buildWhatsAppUrl(active.client_phone, msg);
        if (waUrl) Linking.openURL(waUrl);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حفظ الرد.");
    } finally {
      setSaving(false);
    }
  };

  if (loading && !rows.length) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator color={colors.primary} />
        <Text className="text-sm text-muted mt-3">جاري تحميل رسائل الموقع...</Text>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="px-5" safeAreaClassName="bg-background">
      <View className="flex-row items-center justify-between mt-5 mb-4" style={{ direction: "rtl" }}>
        <View className="flex-1">
          <Text className="text-2xl font-bold text-foreground">رسائل الموقع</Text>
          <Text className="text-sm text-muted mt-1">استفسارات ومستندات الموكلين من بوابة العميل.</Text>
        </View>
        <Pressable
          onPress={() => { setRefreshing(true); load(); }}
          style={({ pressed }) => [{ width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, pressed && { opacity: 0.7 }]}
        >
          <IconSymbol name="arrow.clockwise" size={20} color={colors.primary} />
        </Pressable>
      </View>

      <View className="flex-row mb-4" style={{ gap: 8, direction: "rtl" }}>
        {([
          ["open", `جديدة (${counts.open})`],
          ["replied", `تم الرد (${counts.replied})`],
          ["all", `الكل (${counts.all})`],
        ] as const).map(([key, label]) => {
          const isSelected = filter === key;
          return (
            <Pressable
              key={key}
              onPress={() => setFilter(key)}
              style={{
                flex: 1,
                paddingVertical: 9,
                borderRadius: 12,
                alignItems: "center",
                backgroundColor: isSelected ? colors.primary : colors.surface,
                borderWidth: 1,
                borderColor: isSelected ? colors.primary : colors.border,
              }}
            >
              <Text className="text-xs font-bold" style={{ color: isSelected ? colors.background : colors.foreground }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {error ? <Text className="text-xs mb-3" style={{ color: colors.error, textAlign: "right" }}>{error}</Text> : null}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.primary} />}
        contentContainerStyle={{ paddingBottom: 36 }}
        renderItem={({ item }) => {
          const meta = STATUS_META[item.status] || { label: item.status, color: colors.muted };
          return (
            <Pressable
              onPress={() => openModal(item)}
              style={({ pressed }) => [{ backgroundColor: colors.surface, borderWidth: 1, borderColor: item.status === "pending" ? colors.primary : colors.border, borderRadius: 16, padding: 15, marginBottom: 12, opacity: pressed ? 0.8 : 1, direction: "rtl" }]}
            >
              <View className="flex-row items-center justify-between mb-1">
                <Text className="text-xs font-bold px-2 py-0.5 rounded-md" style={{ backgroundColor: `${meta.color}20`, color: meta.color }}>
                  {meta.label}
                </Text>
                <Text className="text-xs text-muted">{item.file_code} · {new Date(item.created_at).toLocaleDateString("ar-EG")}</Text>
              </View>
              <Text className="text-base font-bold text-foreground mt-1">{item.client_name}</Text>
              <Text className="text-xs font-bold mt-1" style={{ color: colors.primary }}>{item.subject}</Text>
              <Text className="text-xs text-muted mt-1" numberOfLines={2}>{item.message}</Text>
              {item.attachment_name ? (
                <View className="flex-row items-center mt-2">
                  <IconSymbol name="paperclip" size={14} color={colors.primary} />
                  <Text className="text-xs mr-1" style={{ color: colors.primary }}>{item.attachment_name}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View className="rounded-3xl p-8 items-center" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
            <IconSymbol name="envelope.fill" size={36} color={colors.primary} />
            <Text className="text-sm text-muted mt-3">لا توجد رسائل في هذا التصنيف.</Text>
          </View>
        }
      />

      {toast ? (
        <View style={{ position: "absolute", bottom: 18, left: 20, right: 20, backgroundColor: colors.success, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" }}>
          <Text className="text-sm font-bold" style={{ color: "#fff" }}>{toast}</Text>
        </View>
      ) : null}

      <Modal visible={Boolean(active)} transparent animationType="slide" onRequestClose={() => setActive(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0009", justifyContent: "flex-end" }}>
          <View style={{ maxHeight: "94%", backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, direction: "rtl" }}>
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-xl font-bold text-foreground">تفاصيل رسالة الموكل</Text>
              <Pressable onPress={() => setActive(null)} style={{ padding: 6 }}>
                <IconSymbol name="xmark" size={22} color={colors.muted} />
              </Pressable>
            </View>

            {active ? (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
                <View className="rounded-2xl p-4 mb-4" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
                  <Text className="text-base font-bold text-foreground">{active.client_name}</Text>
                  <Text className="text-xs text-muted mt-1">كود الملف: {active.file_code} · مرجع: {active.reference_code}</Text>
                  <Text className="text-xs text-muted mt-1">الهاتف: {active.client_phone}</Text>
                  <Text className="text-sm font-bold mt-3" style={{ color: colors.primary }}>{active.subject}</Text>
                  <Text className="text-sm text-foreground mt-2 leading-6">{active.message}</Text>

                  {active.attachment_path ? (
                    <Pressable
                      onPress={() => handleOpenAttachment(active)}
                      style={{ marginTop: 12, backgroundColor: `${colors.primary}18`, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6 }}
                    >
                      <IconSymbol name="paperclip" size={16} color={colors.primary} />
                      <Text className="text-xs font-bold" style={{ color: colors.primary }}>فتح المرفق: {active.attachment_name || "ملف"}</Text>
                    </Pressable>
                  ) : null}
                </View>

                <Text className="text-sm font-bold text-foreground mb-2">حالة الرسالة</Text>
                <View className="flex-row mb-4" style={{ gap: 8 }}>
                  {([
                    ["replied", "تم الرد"],
                    ["in_review", "قيد المراجعة"],
                    ["closed", "مغلقة"],
                  ] as const).map(([st, lbl]) => (
                    <Pressable
                      key={st}
                      onPress={() => setReplyStatus(st)}
                      style={{
                        flex: 1,
                        paddingVertical: 9,
                        borderRadius: 10,
                        alignItems: "center",
                        backgroundColor: replyStatus === st ? colors.primary : colors.surface,
                        borderWidth: 1,
                        borderColor: replyStatus === st ? colors.primary : colors.border,
                      }}
                    >
                      <Text className="text-xs font-bold" style={{ color: replyStatus === st ? colors.background : colors.foreground }}>{lbl}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text className="text-sm font-bold text-foreground mb-2">رد المكتب (يظهر للموكل في البوابة)</Text>
                <TextInput
                  value={replyText}
                  onChangeText={setReplyText}
                  placeholder="اكتب ردك للموكل هنا..."
                  placeholderTextColor={colors.muted}
                  multiline
                  style={{
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 14,
                    padding: 12,
                    minHeight: 100,
                    color: colors.foreground,
                    textAlign: "right",
                    marginBottom: 14,
                  }}
                />
              </ScrollView>
            ) : null}

            <View style={{ gap: 8 }}>
              <Pressable
                onPress={() => handleSaveReply(false)}
                disabled={saving}
                style={{ backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 14, alignItems: "center", opacity: saving ? 0.6 : 1 }}
              >
                {saving ? <ActivityIndicator color={colors.background} /> : <Text className="text-base font-bold" style={{ color: colors.background }}>حفظ الرد على الموقع</Text>}
              </Pressable>
              {active?.client_phone ? (
                <Pressable
                  onPress={() => handleSaveReply(true)}
                  disabled={saving}
                  style={{ backgroundColor: "#16A34A", borderRadius: 14, paddingVertical: 13, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 6, opacity: saving ? 0.6 : 1 }}
                >
                  <IconSymbol name="message.fill" size={18} color="#fff" />
                  <Text className="text-sm font-bold" style={{ color: "#fff" }}>حفظ الرد + إرسال عبر واتساب</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScreenContainer>
  );
}
