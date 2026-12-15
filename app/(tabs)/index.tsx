import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { ScreenContainer } from "@/components/screen-container";
import { SessionDecisionModal } from "@/components/session-decision-modal";
import { RollEntryModal } from "@/components/roll-entry-modal";
import { PwaInstallBanner } from "@/components/pwa-install-banner";
import { useColors } from "@/hooks/use-colors";
import { useOfflineSync } from "@/hooks/use-offline-sync";
import { getCases, getSessions, type CaseRow, type SessionRow } from "@/lib/office-lists";
import { getCurrentMembership, type OfficeMembership } from "@/lib/office-data";
import { dismissBiometricPrompt, isBiometricEnabled, isBiometricPromptDismissed, isBiometricSupported, registerBiometric } from "@/lib/biometric-lock";
import {
  buildMonthRoll,
  buildRoll,
  formatArabicDate,
  formatArabicMonth,
  groupRoll,
  monthKey,
  sessionTime,
  shiftDateKey,
  shiftMonthKey,
  todayKey,
  tomorrowKey,
  type RollItem,
} from "@/lib/office-roll";

type RollScope = "today" | "tomorrow" | "month";

export default function RollScreen() {
  const colors = useColors();
  const [membership, setMembership] = useState<OfficeMembership | null>(null);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [scope, setScope] = useState<RollScope>("today");
  const [dateKey, setDateKey] = useState(todayKey());
  const [selectedMonth, setSelectedMonth] = useState(monthKey());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [active, setActive] = useState<RollItem | null>(null);
  const [entryOpen, setEntryOpen] = useState(false);
  const [showBioBanner, setShowBioBanner] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const offline = useOfflineSync(membership?.office_id);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  };

  const load = useCallback(async (officeId: string) => {
    setError("");
    try {
      const [caseRows, sessionRows] = await Promise.all([getCases(officeId), getSessions(officeId)]);
      setCases(caseRows);
      setSessions(sessionRows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل الرول.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    Promise.all([isBiometricSupported(), isBiometricEnabled(), isBiometricPromptDismissed()])
      .then(([sup, en, dis]) => {
        if (sup && !en && !dis) setShowBioBanner(true);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    getCurrentMembership()
      .then((m) => {
        setMembership(m);
        if (m) load(m.office_id);
        else setLoading(false);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "تعذر معرفة المكتب.");
        setLoading(false);
      });
  }, [load]);

  const refresh = () => {
    if (membership) {
      setRefreshing(true);
      load(membership.office_id);
    }
  };

  const selectScope = (next: RollScope) => {
    setScope(next);
    if (next === "today") setDateKey(todayKey());
    else if (next === "tomorrow") setDateKey(tomorrowKey());
    else setSelectedMonth(monthKey());
  };

  const today = todayKey();
  const tomorrow = tomorrowKey();
  const todayCount = useMemo(() => buildRoll(sessions, cases, today).length, [sessions, cases, today]);
  const tomorrowCount = useMemo(() => buildRoll(sessions, cases, tomorrow).length, [sessions, cases, tomorrow]);
  const monthGroups = useMemo(() => buildMonthRoll(sessions, cases, selectedMonth), [sessions, cases, selectedMonth]);
  const monthTotalCount = useMemo(() => monthGroups.reduce((s, g) => s + g.items.length, 0), [monthGroups]);

  const dayRoll = useMemo(() => buildRoll(sessions, cases, dateKey), [sessions, cases, dateKey]);
  const dayGroups = useMemo(() => groupRoll(dayRoll), [dayRoll]);

  const isManager = membership?.role === "manager";
  const headerTitle = scope === "month" ? "رول الشهر" : dateKey === today ? "رول اليوم" : dateKey === tomorrow ? "رول غداً" : "رول الجلسات";
  const headerSubtitle = scope === "month" ? formatArabicMonth(selectedMonth) : formatArabicDate(dateKey);

  if (loading) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator color={colors.primary} />
        <Text className="text-sm text-muted mt-3">جارٍ تحميل الرول...</Text>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="px-5" safeAreaClassName="bg-background">
      <StatusBar style="dark" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        contentContainerStyle={{ paddingTop: 18, paddingBottom: 48 }}
      >
        <View className="flex-row items-center justify-between mb-4" style={{ direction: "rtl" }}>
          <View className="flex-1">
            <Text className="text-2xl font-bold text-foreground">{headerTitle}</Text>
            <Text className="text-sm text-muted mt-1">{headerSubtitle}</Text>
          </View>
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => setEntryOpen(true)}
              style={({ pressed }) => [{ paddingHorizontal: 12, height: 42, borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary }, pressed && { opacity: 0.8 }]}
            >
              <IconSymbol name="plus" size={18} color={colors.background} />
              <Text className="text-xs font-bold" style={{ color: colors.background }}>إدخال رول</Text>
            </Pressable>
            {isManager ? (
              <Pressable
                onPress={() => router.push("/(tabs)/notifications")}
                style={({ pressed }) => [{ width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, pressed && { opacity: 0.7 }]}
              >
                <IconSymbol name="bell.fill" size={20} color={colors.primary} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => router.push("/(tabs)/dashboard")}
              style={({ pressed }) => [{ width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, pressed && { opacity: 0.7 }]}
            >
              <IconSymbol name="house.fill" size={20} color={colors.primary} />
            </Pressable>
          </View>
        </View>

        {/* محوّل اليوم / غداً / الشهر */}
        <View className="flex-row mb-3" style={{ gap: 8, direction: "rtl" }}>
          {([
            ["today", `اليوم (${todayCount})`],
            ["tomorrow", `غداً (${tomorrowCount})`],
            ["month", `الشهر (${monthTotalCount})`],
          ] as const).map(([key, label]) => {
            const activeTab = scope === key;
            return (
              <Pressable
                key={key}
                onPress={() => selectScope(key)}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 12,
                  alignItems: "center",
                  backgroundColor: activeTab ? colors.primary : colors.surface,
                  borderWidth: 1,
                  borderColor: activeTab ? colors.primary : colors.border,
                }}
              >
                <Text className="text-xs font-bold" style={{ color: activeTab ? colors.background : colors.foreground }}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* تنقل الأيام أو الأشهر */}
        {scope === "month" ? (
          <View className="flex-row items-center justify-between mb-4" style={{ direction: "rtl" }}>
            <Pressable
              onPress={() => setSelectedMonth(shiftMonthKey(selectedMonth, -1))}
              style={{ paddingHorizontal: 12, height: 38, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
            >
              <IconSymbol name="chevron.right" size={18} color={colors.primary} />
              <Text className="text-xs font-bold text-foreground">الشهر السابق</Text>
            </Pressable>
            <Pressable
              onPress={() => setSelectedMonth(monthKey())}
              style={{ paddingHorizontal: 16, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
            >
              <Text className="text-xs font-bold" style={{ color: colors.primary }}>{formatArabicMonth(selectedMonth)}</Text>
            </Pressable>
            <Pressable
              onPress={() => setSelectedMonth(shiftMonthKey(selectedMonth, 1))}
              style={{ paddingHorizontal: 12, height: 38, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
            >
              <Text className="text-xs font-bold text-foreground">الشهر التالي</Text>
              <IconSymbol name="chevron.left" size={18} color={colors.primary} />
            </Pressable>
          </View>
        ) : (
          <View className="flex-row items-center justify-between mb-4" style={{ direction: "rtl" }}>
            <Pressable
              onPress={() => {
                const next = shiftDateKey(dateKey, -1);
                setDateKey(next);
                if (next === today) setScope("today");
                else if (next === tomorrow) setScope("tomorrow");
              }}
              style={{ paddingHorizontal: 12, height: 38, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
            >
              <IconSymbol name="chevron.right" size={18} color={colors.primary} />
              <Text className="text-xs font-bold text-foreground">اليوم السابق</Text>
            </Pressable>
            <Text className="text-xs font-bold text-muted">{dateKey}</Text>
            <Pressable
              onPress={() => {
                const next = shiftDateKey(dateKey, 1);
                setDateKey(next);
                if (next === today) setScope("today");
                else if (next === tomorrow) setScope("tomorrow");
              }}
              style={{ paddingHorizontal: 12, height: 38, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
            >
              <Text className="text-xs font-bold text-foreground">اليوم التالي</Text>
              <IconSymbol name="chevron.left" size={18} color={colors.primary} />
            </Pressable>
          </View>
        )}

        <View className="rounded-2xl px-4 py-3 mb-4 flex-row items-center justify-between" style={{ backgroundColor: offline.isOnline ? `${colors.success}18` : `${colors.warning}22`, direction: "rtl" }}>
          <Text className="text-xs font-bold" style={{ color: offline.isOnline ? colors.success : colors.warning }}>
            {offline.isOnline ? "متصل" : "غير متصل — يعمل دون اتصال"}
          </Text>
          <Text className="text-xs text-muted">
            {scope === "month" ? `${monthTotalCount} جلسة في الشهر` : `${dayRoll.length} جلسة`}
            {offline.pending > 0 ? ` · ${offline.pending} معلقة` : ""}
          </Text>
        </View>

        <PwaInstallBanner />

        {showBioBanner ? (
          <View className="rounded-2xl p-3.5 mb-4 flex-row items-center justify-between" style={{ backgroundColor: "#101b2d", borderWidth: 1, borderColor: "#C9A24D", direction: "rtl" }}>
            <View className="flex-1 ml-2">
              <Text className="text-xs font-bold" style={{ color: "#C9A24D" }}>حماية تطبيق قيد بالبصمة</Text>
              <Text className="text-xs mt-0.5" style={{ color: "#E2E8F0" }}>فعّل الفتح ببصمة الإصبع لهذا الهاتف.</Text>
            </View>
            <View className="flex-row items-center" style={{ gap: 6 }}>
              <Pressable
                disabled={bioBusy}
                onPress={async () => {
                  setBioBusy(true);
                  try {
                    await registerBiometric(membership?.display_name || "مالك المكتب");
                    setShowBioBanner(false);
                    showToast("تم تفعيل الفتح ببصمة الإصبع بنجاح ✓");
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "تعذر تفعيل البصمة.");
                  } finally {
                    setBioBusy(false);
                  }
                }}
                style={{ backgroundColor: "#C9A24D", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 }}
              >
                <Text className="text-xs font-bold" style={{ color: "#101b2d" }}>{bioBusy ? "..." : "تفعيل"}</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await dismissBiometricPrompt();
                  setShowBioBanner(false);
                }}
                style={{ paddingHorizontal: 8, paddingVertical: 7 }}
              >
                <Text className="text-xs" style={{ color: "#94A3B8" }}>لاحقاً</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {error ? (
          <View className="rounded-2xl p-4 mb-4" style={{ backgroundColor: `${colors.error}18`, borderWidth: 1, borderColor: `${colors.error}55`, direction: "rtl" }}>
            <Text className="text-sm" style={{ color: colors.error }}>{error}</Text>
            <Pressable onPress={refresh} style={{ marginTop: 8, alignSelf: "flex-start" }}>
              <Text className="text-sm font-bold" style={{ color: colors.primary }}>إعادة المحاولة</Text>
            </Pressable>
          </View>
        ) : null}

        {scope === "month" ? (
          !monthGroups.length ? (
            <View className="rounded-3xl p-8 items-center" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <IconSymbol name="calendar" size={40} color={colors.primary} />
              <Text className="text-base font-bold text-foreground mt-4">لا توجد جلسات في هذا الشهر</Text>
            </View>
          ) : (
            monthGroups.map((dayGroup) => (
              <View key={dayGroup.dateKey} className="mb-5">
                <View className="flex-row items-center justify-between mb-2 px-1" style={{ direction: "rtl" }}>
                  <View className="flex-row items-center">
                    <IconSymbol name="calendar" size={16} color={colors.primary} />
                    <Text className="text-sm font-bold text-foreground mr-2">{dayGroup.label}</Text>
                  </View>
                  <Text className="text-xs text-muted">{dayGroup.items.length} جلسة</Text>
                </View>
                {dayGroup.items.map((item) => (
                  <RollCard key={item.session.id} item={item} colors={colors} canEdit={isManager || !item.session.decision} onTransfer={() => setActive(item)} />
                ))}
              </View>
            ))
          )
        ) : !dayRoll.length ? (
          <View className="rounded-3xl p-8 items-center" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
            <IconSymbol name="building.columns.fill" size={40} color={colors.primary} />
            <Text className="text-base font-bold text-foreground mt-4">لا توجد جلسات في هذا اليوم</Text>
            <Text className="text-sm text-muted mt-2 text-center">تنقّل بين اليوم وغداً والشهر أو ابحث عن قضية من تبويب القضايا لترحيل جلسة.</Text>
          </View>
        ) : (
          dayGroups.map((group) => (
            <View key={`${group.court}-${group.circuit}`} className="mb-5">
              <View className="flex-row items-center mb-3" style={{ direction: "rtl" }}>
                <IconSymbol name="building.columns.fill" size={18} color={colors.primary} />
                <Text className="text-base font-bold text-foreground mr-2">{group.court}</Text>
                <Text className="text-xs text-muted mr-2">· {group.circuit}</Text>
              </View>
              {group.items.map((item) => (
                <RollCard key={item.session.id} item={item} colors={colors} canEdit={isManager || !item.session.decision} onTransfer={() => setActive(item)} />
              ))}
            </View>
          ))
        )}
      </ScrollView>

      {toast ? (
        <View style={{ position: "absolute", bottom: 18, left: 20, right: 20, backgroundColor: colors.success, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" }}>
          <Text className="text-sm font-bold" style={{ color: "#fff" }}>{toast}</Text>
        </View>
      ) : null}

      <RollEntryModal
        visible={entryOpen}
        onClose={() => setEntryOpen(false)}
        officeId={membership?.office_id ?? ""}
        initialDate={scope === "tomorrow" ? tomorrow : dateKey}
        cases={cases}
        onAdded={() => {
          refresh();
          showToast("تمت إضافة الجلسة للرول بنجاح ✓");
        }}
      />

      <SessionDecisionModal
        visible={Boolean(active)}
        onClose={() => setActive(null)}
        officeId={membership?.office_id ?? ""}
        item={active}
        onSubmitted={() => {
          refresh();
          showToast(offline.isOnline ? "تم حفظ القرار والترحيل بنجاح ✓" : "تم الحفظ محلياً وسيتم التزامن تلقائياً ✓");
        }}
      />
    </ScreenContainer>
  );
}

function RollCard({ item, colors, canEdit, onTransfer }: { item: RollItem; colors: ReturnType<typeof useColors>; canEdit: boolean; onTransfer: () => void }) {
  const c = item.case;
  const time = sessionTime(item.session.session_date);
  const done = Boolean(item.session.decision);
  return (
    <View className="rounded-2xl p-4 mb-3" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: done ? `${colors.success}66` : colors.border, direction: "rtl" }}>
      <View className="flex-row items-start justify-between">
        <View className="flex-1">
          <View className="flex-row items-center mb-1">
            <View className="w-7 h-7 rounded-lg items-center justify-center ml-2" style={{ backgroundColor: `${colors.primary}20` }}>
              <Text className="text-xs font-bold" style={{ color: colors.primary }}>{item.rollNumber}</Text>
            </View>
            <Text className="text-sm font-bold text-foreground flex-1" numberOfLines={1}>{c?.client_name || "بدون اسم عميل"}</Text>
          </View>
          <Text className="text-xs text-muted mt-1">القضية: {c?.case_number || c?.case_code || "غير مسجل"}{c?.case_year ? ` / ${c.case_year}` : ""}</Text>
          <Text className="text-xs text-muted mt-1">{item.court} · {item.circuit}{time ? ` · ${time}` : ""}</Text>
          {item.session.required_action ? <Text className="text-xs mt-1" style={{ color: colors.primary }}>المطلوب: {item.session.required_action}</Text> : null}
          <Text className="text-xs mt-1" style={{ color: done ? colors.success : colors.muted }}>
            {done ? `القرار: ${item.session.decision}` : `الحالة: ${item.session.case_status || "غير محددة"}`}
          </Text>
        </View>
      </View>
      {canEdit ? (
        <Pressable
          onPress={onTransfer}
          style={({ pressed }) => [{ marginTop: 12, backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 11, alignItems: "center", flexDirection: "row", justifyContent: "center", opacity: pressed ? 0.8 : 1 }]}
        >
          <IconSymbol name="building.columns.fill" size={18} color={colors.surface} />
          <Text className="text-sm font-bold mr-2" style={{ color: colors.surface }}>{done ? "تعديل القرار / ترحيل" : "إثبات القرار والترحيل"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
