import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { DateField, Field } from "@/components/form-fields";
import { useColors } from "@/hooks/use-colors";
import { useOfflineSync } from "@/hooks/use-offline-sync";
import { getCurrentMembership, type OfficeMembership } from "@/lib/office-data";
import { getCases, getFinancialTransactions, type CaseRow, type FinancialTransaction } from "@/lib/office-lists";
import { queueExpense, queueIncome, queuePayment } from "@/lib/office-actions";
import { todayKey } from "@/lib/office-roll";

type Totals = { income: number; expense: number; officeIncome: number; officeExpense: number; caseIncome: number; caseExpense: number; fileIncome: number; fileExpense: number };
const emptyTotals: Totals = { income: 0, expense: 0, officeIncome: 0, officeExpense: 0, caseIncome: 0, caseExpense: 0, fileIncome: 0, fileExpense: 0 };

function calculate(rows: FinancialTransaction[]): Totals {
  return rows.reduce((t, r) => {
    const value = Number(r.amount) || 0;
    t[r.transaction_type] += value;
    const key = `${r.transaction_scope}${r.transaction_type === "income" ? "Income" : "Expense"}` as keyof Totals;
    if (key in t) t[key] += value;
    return t;
  }, { ...emptyTotals });
}

export default function FinanceScreen() {
  const colors = useColors();
  const [membership, setMembership] = useState<OfficeMembership | null>(null);
  const [rows, setRows] = useState<FinancialTransaction[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [totals, setTotals] = useState(emptyTotals);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalMode, setModalMode] = useState<"expense" | "income" | null>(null);
  const [toast, setToast] = useState("");
  const offline = useOfflineSync(membership?.office_id);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  };

  const load = useCallback(async () => {
    if (!membership || membership.role !== "manager") return;
    setLoading(true);
    try {
      const [data, caseRows] = await Promise.all([
        getFinancialTransactions(membership.office_id),
        getCases(membership.office_id),
      ]);
      setRows(data);
      setCases(caseRows);
      setTotals(calculate(data));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [membership]);

  useEffect(() => {
    getCurrentMembership()
      .then(setMembership)
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (membership && membership.role !== "manager") {
    return (
      <ScreenContainer className="px-5" safeAreaClassName="bg-background">
        <View className="rounded-3xl p-6 mt-8" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, direction: "rtl" }}>
          <IconSymbol name="lock.fill" size={30} color={colors.primary} />
          <Text className="text-xl font-bold text-foreground mt-4">البيانات المالية للمالك فقط</Text>
          <Text className="text-sm text-muted mt-3">لا تظهر أرقام الأتعاب المتفق عليها أو المقبوضة أو المتبقية لأعضاء الفريق.</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (loading && !rows.length) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator color={colors.primary} />
        <Text className="text-sm text-muted mt-3">جاري تحميل دفتر المالية...</Text>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="px-5" safeAreaClassName="bg-background">
      <View className="flex-row items-center justify-between mt-5 mb-4" style={{ direction: "rtl" }}>
        <View>
          <Text className="text-2xl font-bold text-foreground">المالية</Text>
          <Text className="text-sm text-muted mt-1">دفتر موحد للمكتب والقضايا والملفات</Text>
        </View>
      </View>

      {/* أزرار الإضافة السريعة للمصروف والمتحصل */}
      <View className="flex-row mb-4" style={{ gap: 10, direction: "rtl" }}>
        <Pressable
          onPress={() => setModalMode("income")}
          style={({ pressed }) => [{ flex: 1, backgroundColor: colors.success, borderRadius: 14, paddingVertical: 12, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 6, opacity: pressed ? 0.85 : 1 }]}
        >
          <IconSymbol name="plus" size={18} color="#fff" />
          <Text className="text-xs font-bold" style={{ color: "#fff" }}>إضافة دفعة مقبوضة</Text>
        </Pressable>
        <Pressable
          onPress={() => setModalMode("expense")}
          style={({ pressed }) => [{ flex: 1, backgroundColor: colors.error, borderRadius: 14, paddingVertical: 12, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 6, opacity: pressed ? 0.85 : 1 }]}
        >
          <IconSymbol name="plus" size={18} color="#fff" />
          <Text className="text-xs font-bold" style={{ color: "#fff" }}>إضافة مصروف</Text>
        </Pressable>
      </View>

      <View className="rounded-2xl p-4 mb-4" style={{ backgroundColor: colors.foreground, direction: "rtl" }}>
        <Text className="text-xs" style={{ color: colors.primary }}>الصافي العام</Text>
        <Text className="text-3xl font-bold mt-1" style={{ color: colors.background }}>{(totals.income - totals.expense).toFixed(2)} ج.م</Text>
        <Text className="text-xs mt-2" style={{ color: "#B9C5D0" }}>متحصلات {totals.income.toFixed(2)} · مصروفات {totals.expense.toFixed(2)}</Text>
      </View>

      <View className="flex-row flex-wrap justify-between mb-4" style={{ direction: "rtl" }}>
        {[
          ["متحصلات المكتب", totals.officeIncome, colors.success],
          ["مصروفات المكتب", totals.officeExpense, colors.error],
          ["صافي القضايا", totals.caseIncome - totals.caseExpense, colors.primary],
          ["صافي الملفات", totals.fileIncome - totals.fileExpense, colors.primary],
        ].map(([label, value, color]) => (
          <View key={String(label)} className="rounded-2xl p-3 mb-3" style={{ width: "48.2%", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
            <Text className="text-xs text-muted">{label}</Text>
            <Text className="text-lg font-bold mt-2" style={{ color: color as string }}>{Number(value).toFixed(2)}</Text>
          </View>
        ))}
      </View>

      <View className="rounded-2xl px-4 py-3 mb-4 flex-row items-center justify-between" style={{ backgroundColor: offline.isOnline ? `${colors.success}18` : `${colors.warning}22`, direction: "rtl" }}>
        <Text className="text-xs font-bold" style={{ color: offline.isOnline ? colors.success : colors.warning }}>{offline.isOnline ? "متصل" : "غير متصل"}</Text>
        <Text className="text-xs text-muted">{offline.pending ? `${offline.pending} معلقة` : "المزامنة محدثة"}</Text>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.primary} />}
        contentContainerStyle={{ paddingBottom: 30 }}
        ListHeaderComponent={<Text className="text-lg font-bold text-foreground mb-3" style={{ textAlign: "right" }}>آخر العمليات ({rows.length})</Text>}
        renderItem={({ item }) => <TransactionCard item={item} colors={colors} />}
        ListEmptyComponent={<Text className="text-sm text-muted text-center py-8">لا توجد عمليات مالية بعد.</Text>}
      />

      {toast ? (
        <View style={{ position: "absolute", bottom: 18, left: 20, right: 20, backgroundColor: colors.success, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" }}>
          <Text className="text-sm font-bold" style={{ color: "#fff" }}>{toast}</Text>
        </View>
      ) : null}

      {membership && modalMode ? (
        <FinanceEntryModal
          visible={Boolean(modalMode)}
          mode={modalMode}
          officeId={membership.office_id}
          cases={cases}
          onClose={() => setModalMode(null)}
          onSaved={() => {
            const label = modalMode === "income" ? "تم تسجيل الدفعة المقبوضة بنجاح ✓" : "تم تسجيل المصروف بنجاح ✓";
            setModalMode(null);
            load();
            showToast(label);
          }}
        />
      ) : null}
    </ScreenContainer>
  );
}

function TransactionCard({ item, colors }: { item: FinancialTransaction; colors: ReturnType<typeof useColors> }) {
  const income = item.transaction_type === "income";
  const scope = item.transaction_scope === "office" ? "المكتب" : item.transaction_scope === "case" ? "قضية" : "ملف";
  return (
    <View className="rounded-2xl p-4 mb-3" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, direction: "rtl" }}>
      <View className="flex-row items-center justify-between">
        <Text className="text-sm font-bold text-foreground">{income ? "متحصل" : "مصروف"} · {scope}</Text>
        <Text className="text-sm font-bold" style={{ color: income ? colors.success : colors.error }}>{income ? "+" : "-"}{Number(item.amount).toFixed(2)} ج.م</Text>
      </View>
      <Text className="text-xs text-muted mt-2">{item.transaction_date} · {item.category}</Text>
      <Text className="text-xs text-muted mt-1">{item.description || "بدون ملاحظة"}</Text>
    </View>
  );
}

function FinanceEntryModal({
  visible,
  mode,
  officeId,
  cases,
  onClose,
  onSaved,
}: {
  visible: boolean;
  mode: "expense" | "income";
  officeId: string;
  cases: CaseRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const colors = useColors();
  const [scope, setScope] = useState<"office" | "case">("case");
  const [caseSearch, setCaseSearch] = useState("");
  const [caseId, setCaseId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayKey());
  const [category, setCategory] = useState(mode === "income" ? "دفعة أتعاب" : "مصروفات تشغيلية");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (visible) {
      setScope(mode === "income" ? "case" : "office");
      setCaseSearch("");
      setCaseId("");
      setAmount("");
      setDate(todayKey());
      setCategory(mode === "income" ? "دفعة أتعاب" : "مصروفات تشغيلية");
      setDescription("");
      setError("");
    }
  }, [visible, mode]);

  const filteredCases = useMemo(() => {
    const q = caseSearch.trim().toLowerCase();
    return cases
      .filter((c) => `${c.client_name ?? ""} ${c.case_number ?? ""} ${c.case_code ?? ""}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [cases, caseSearch]);

  const submit = async () => {
    const num = Number(amount);
    if (!(num > 0)) return setError("أدخل مبلغاً صحيحاً أكبر من صفر.");
    if (scope === "case" && !caseId) return setError("اختر القضية المرتبطة بالعملية.");
    setSaving(true);
    setError("");
    try {
      if (mode === "expense") {
        await queueExpense(officeId, {
          scope,
          caseId: scope === "case" ? caseId : undefined,
          amount: num,
          expenseDate: date,
          category: category.trim() || "مصروفات",
          description: description.trim(),
        });
      } else if (scope === "case") {
        await queuePayment(officeId, {
          caseId,
          amount: num,
          date,
          note: description.trim() || category.trim(),
        });
      } else {
        await queueIncome(officeId, {
          scope: "office",
          amount: num,
          transactionDate: date,
          category: category.trim() || "متحصلات",
          description: description.trim(),
        });
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حفظ العملية.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0009", justifyContent: "flex-end" }}>
        <View style={{ maxHeight: "92%", backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, direction: "rtl" }}>
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-xl font-bold text-foreground">{mode === "income" ? "إضافة دفعة مقبوضة" : "إضافة مصروف"}</Text>
            <Pressable onPress={onClose} style={{ padding: 6 }}>
              <IconSymbol name="xmark" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
            <View className="flex-row mb-4" style={{ gap: 8 }}>
              {(["case", "office"] as const).map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setScope(s)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 12,
                    alignItems: "center",
                    backgroundColor: scope === s ? colors.primary : colors.surface,
                    borderWidth: 1,
                    borderColor: scope === s ? colors.primary : colors.border,
                  }}
                >
                  <Text className="text-xs font-bold" style={{ color: scope === s ? colors.background : colors.foreground }}>
                    {s === "case" ? "مرتبط بقضية" : "مصروف / إيراد مكتب"}
                  </Text>
                </Pressable>
              ))}
            </View>

            {scope === "case" ? (
              <View className="mb-4">
                <Text className="text-sm font-bold text-foreground mb-2">ابحث واختر القضية *</Text>
                <TextInput
                  value={caseSearch}
                  onChangeText={setCaseSearch}
                  placeholder="اسم العميل أو رقم الدعوى..."
                  placeholderTextColor={colors.muted}
                  style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: colors.foreground, textAlign: "right", marginBottom: 8 }}
                />
                {filteredCases.map((c) => {
                  const chosen = c.id === caseId;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        setCaseId(c.id);
                        setCaseSearch(`${c.client_name || "عميل"} · ${c.case_number || c.case_code || ""}`);
                      }}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        marginBottom: 6,
                        backgroundColor: chosen ? `${colors.primary}20` : colors.surface,
                        borderWidth: 1,
                        borderColor: chosen ? colors.primary : colors.border,
                      }}
                    >
                      <Text className="text-xs font-bold text-foreground">{c.client_name || "بدون اسم"}</Text>
                      <Text className="text-xs text-muted mt-0.5">دعوى: {c.case_number || "—"} · {c.case_code || ""}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <Field label="المبلغ (ج.م) *" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="numeric" />
            <DateField label="التاريخ *" value={date} onChange={setDate} />
            <Field label={mode === "income" ? "نوع المتحصل" : "بند المصروف"} value={category} onChangeText={setCategory} placeholder={mode === "income" ? "دفعة أتعاب" : "رسوم / انتقالات / تشغيلية"} />
            <Field label="ملاحظة" value={description} onChangeText={setDescription} placeholder="بيان اختياري" multiline />
            {error ? <Text className="text-sm mb-3" style={{ color: colors.error }}>{error}</Text> : null}
          </ScrollView>
          <Pressable onPress={submit} disabled={saving} style={{ backgroundColor: mode === "income" ? colors.success : colors.error, borderRadius: 16, paddingVertical: 15, alignItems: "center", opacity: saving ? 0.6 : 1 }}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text className="text-base font-bold" style={{ color: "#fff" }}>{mode === "income" ? "حفظ الدفعة المقبوضة" : "حفظ المصروف"}</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
