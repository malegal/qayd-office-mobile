import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Share, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { getCurrentMembership } from "@/lib/office-data";
import { createInvite, createRecoveryCodes, listOfficeMembers, revokeMember, setMemberRole, type InviteRole } from "@/lib/office-onboarding";

type Member = { user_id: string; display_name: string | null; role: string; created_at: string };

export default function TeamScreen() {
  const colors = useColors();
  const [officeId, setOfficeId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [contact, setContact] = useState("");
  const [role, setRole] = useState<InviteRole>("lawyer");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [recovery, setRecovery] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const m = await getCurrentMembership();
    if (!m || m.role !== "manager") {
      router.replace("/(tabs)");
      return;
    }
    setOfficeId(m.office_id);
    setMembers(await listOfficeMembers(m.office_id));
  };

  useEffect(() => {
    load().catch(() => setError("تعذر تحميل أعضاء المكتب."));
  }, []);

  const invite = async () => {
    if (!contact.trim()) return setError("أدخل البريد أو الهاتف أولًا.");
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const x = await createInvite(officeId, contact, role);
      setCode(x.code);
      setContact("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إنشاء الدعوة.");
    } finally {
      setBusy(false);
    }
  };

  const shareCode = async () => {
    const msg = `رمز الانضمام إلى فريق مكتب قيد: ${code}`;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(msg);
        setCopied(true);
      }
    } catch {}
    try {
      await Share.share({ message: msg });
    } catch {}
  };

  const recover = async () => {
    try {
      setRecovery(await createRecoveryCodes(officeId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إنشاء رموز الاسترداد.");
    }
  };

  if (!officeId && !error) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 20, backgroundColor: colors.background }}>
      <View style={{ direction: "rtl" }}>
        <Pressable onPress={() => router.back()} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <IconSymbol name="arrow.left" size={18} color={colors.primary} />
          <Text style={{ color: colors.primary, fontWeight: "700" }}>رجوع</Text>
        </Pressable>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 20 }}>
          <IconSymbol name="person.crop.circle" size={28} color={colors.primary} />
          <Text className="text-2xl font-bold text-foreground">إدارة فريق المكتب</Text>
        </View>
        <Text className="text-sm text-muted mt-2 mb-5">
          أنشئ دعوة للمحامي المساعد وأرسلها مباشرة. العضو يستطيع تسجيل العمل، ولا يرى أرقام المكتب أو يستطيع تعديل أو حذف السجلات.
        </Text>

        <View className="rounded-2xl p-4 mb-5" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
          <Text className="text-base font-bold text-foreground mb-3">إضافة عضو أو محامٍ جديد</Text>
          <TextInput
            value={contact}
            onChangeText={setContact}
            placeholder="البريد الإلكتروني أو الهاتف"
            placeholderTextColor={colors.muted}
            className="border border-border rounded-xl px-3 py-3 text-foreground mb-3"
            style={{ backgroundColor: colors.surface, textAlign: "left" }}
          />
          <View className="flex-row mb-3">
            {([["lawyer", "محامي"], ["member", "عضو فريق"], ["staff", "سكرتيرة"], ["accountant", "محاسب"]] as const).map(([r, label]) => (
              <Pressable
                key={r}
                onPress={() => setRole(r)}
                style={{ flex: 1, padding: 9, marginLeft: 5, borderRadius: 10, backgroundColor: role === r ? colors.primary : colors.background, borderWidth: 1, borderColor: colors.border }}
              >
                <Text style={{ textAlign: "center", color: role === r ? colors.surface : colors.foreground, fontWeight: "700", fontSize: 11 }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={invite} disabled={busy} style={{ backgroundColor: colors.primary, borderRadius: 12, padding: 13, alignItems: "center", opacity: busy ? 0.6 : 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {busy ? <ActivityIndicator color={colors.surface} /> : <IconSymbol name="plus.circle" size={19} color={colors.surface} />}
              <Text style={{ color: colors.surface, fontWeight: "700" }}>إنشاء كود الدعوة</Text>
            </View>
          </Pressable>

          {code ? (
            <View className="rounded-xl p-3 mt-4" style={{ backgroundColor: colors.background, borderWidth: 1, borderColor: colors.primary }}>
              <Text className="text-xs text-muted text-center">أرسل هذا الكود للعضو</Text>
              <Text className="text-2xl font-bold mt-1" style={{ color: colors.primary, textAlign: "center", letterSpacing: 2 }}>{code}</Text>
              <Pressable onPress={shareCode} className="rounded-lg py-2 mt-3" style={{ backgroundColor: colors.surface, alignItems: "center", borderWidth: 1, borderColor: colors.border }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <IconSymbol name="square.and.arrow.up" size={18} color={colors.primary} />
                  <Text className="text-sm font-bold" style={{ color: colors.primary }}>
                    {copied ? "✓ تم نسخ الكود للمشاركة" : "نسخ ومشاركة الكود"}
                  </Text>
                </View>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View className="rounded-2xl p-4 mb-5" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <IconSymbol name="person.crop.circle" size={20} color={colors.primary} />
            <Text className="text-base font-bold text-foreground">أعضاء المكتب</Text>
          </View>
          {members.map((m) => (
            <View key={m.user_id} className="py-3 border-b border-border">
              <Text className="text-sm font-bold text-foreground">{m.display_name || m.user_id}</Text>
              <Text className="text-xs text-muted mt-1">{m.role}</Text>
              {m.role !== "manager" ? (
                <>
                  <View className="flex-row mt-2">
                    {([["lawyer", "محامي"], ["member", "عضو"], ["staff", "سكرتيرة"], ["accountant", "محاسب"]] as const).map(([r, label]) => (
                      <Pressable
                        key={r}
                        onPress={() => setMemberRole(officeId, m.user_id, r).then(load)}
                        style={{ flex: 1, padding: 7, marginLeft: 5, borderRadius: 8, backgroundColor: m.role === r ? colors.primary : colors.background, borderWidth: 1, borderColor: colors.border }}
                      >
                        <Text style={{ textAlign: "center", fontSize: 10, fontWeight: "700", color: m.role === r ? colors.surface : colors.foreground }}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable onPress={() => revokeMember(officeId, m.user_id).then(load)}>
                    <Text className="text-xs mt-2 font-bold" style={{ color: colors.error }}>إزالة من المكتب</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          ))}
        </View>

        <Pressable onPress={recover} className="rounded-xl p-4" style={{ backgroundColor: colors.foreground }}>
          <Text style={{ color: colors.primary, fontWeight: "700", textAlign: "center" }}>إنشاء رموز استرداد جديدة للمالك</Text>
        </Pressable>
        {recovery.length ? <Text className="text-sm text-foreground mt-3" style={{ textAlign: "center" }}>{recovery.join("\n")}</Text> : null}
        {error ? <Text className="text-sm mt-4" style={{ color: colors.error }}>{error}</Text> : null}
      </View>
    </ScrollView>
  );
}
