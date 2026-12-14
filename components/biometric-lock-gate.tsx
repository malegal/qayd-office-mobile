import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { ActivityIndicator, AppState, Platform, Pressable, Text, View } from "react-native";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { disableBiometric, isBiometricEnabled, verifyBiometric } from "@/lib/biometric-lock";
import { supabase } from "@/lib/supabase";

const LOCK_BACKGROUND_GRACE_MS = 30_000;

export function BiometricLockGate({ children }: PropsWithChildren) {
  const [checking, setChecking] = useState(true);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const backgroundAtRef = useRef<number | null>(null);
  const autoPromptedRef = useRef(false);

  const unlock = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      await verifyBiometric();
      setLocked(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تم إلغاء التحقق من البصمة. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    isBiometricEnabled()
      .then((enabled) => {
        if (!mounted) return;
        setLocked(enabled);
        setChecking(false);
        if (enabled && !autoPromptedRef.current) {
          autoPromptedRef.current = true;
          setTimeout(() => {
            unlock().catch(() => undefined);
          }, 250);
        }
      })
      .catch(() => {
        if (mounted) setChecking(false);
      });
    return () => {
      mounted = false;
    };
  }, [unlock]);

  useEffect(() => {
    const handleBackground = () => {
      backgroundAtRef.current = Date.now();
    };
    const handleForeground = async () => {
      const bgAt = backgroundAtRef.current;
      backgroundAtRef.current = null;
      if (!bgAt) return;
      if (Date.now() - bgAt >= LOCK_BACKGROUND_GRACE_MS) {
        if (await isBiometricEnabled()) {
          setLocked(true);
          setError("");
        }
      }
    };

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" || state === "inactive") handleBackground();
      else if (state === "active") handleForeground();
    });

    let onVisChange: (() => void) | undefined;
    if (Platform.OS === "web" && typeof document !== "undefined") {
      onVisChange = () => {
        if (document.visibilityState === "hidden") handleBackground();
        else if (document.visibilityState === "visible") handleForeground();
      };
      document.addEventListener("visibilitychange", onVisChange);
    }

    return () => {
      sub.remove();
      if (onVisChange && typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisChange);
      }
    };
  }, []);

  const handleFallbackPasswordLogin = async () => {
    await disableBiometric();
    await supabase.auth.signOut();
    setLocked(false);
  };

  if (checking) {
    return (
      <View style={{ flex: 1, backgroundColor: "#101b2d", alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color="#C9A24D" size="large" />
      </View>
    );
  }

  if (locked) {
    return (
      <View style={{ flex: 1, backgroundColor: "#101b2d", alignItems: "center", justifyContent: "center", padding: 28, direction: "rtl" }}>
        <View style={{ width: 84, height: 84, borderRadius: 24, backgroundColor: "#192842", borderWidth: 1.5, borderColor: "#C9A24D", alignItems: "center", justifyContent: "center", marginBottom: 22 }}>
          <IconSymbol name="lock.fill" size={38} color="#C9A24D" />
        </View>
        <Text style={{ fontSize: 28, fontWeight: "800", color: "#C9A24D", marginBottom: 8 }}>قيد</Text>
        <Text style={{ fontSize: 16, fontWeight: "700", color: "#FFFFFF", marginBottom: 8 }}>التطبيق مقفل لحماية بيانات المكتب</Text>
        <Text style={{ fontSize: 13, color: "#94A3B8", textAlign: "center", marginBottom: 28 }}>
          استخدم بصمة الإصبع أو بصمة الوجه لفتح التطبيق
        </Text>

        {error ? (
          <View style={{ backgroundColor: "#7F1D1D", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 18, width: "100%" }}>
            <Text style={{ color: "#FCA5A5", fontSize: 12, textAlign: "center" }}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={unlock}
          disabled={busy}
          style={({ pressed }) => ({
            width: "100%",
            backgroundColor: "#C9A24D",
            borderRadius: 16,
            paddingVertical: 15,
            alignItems: "center",
            opacity: busy || pressed ? 0.8 : 1,
            marginBottom: 14,
          })}
        >
          {busy ? (
            <ActivityIndicator color="#101b2d" />
          ) : (
            <Text style={{ color: "#101b2d", fontSize: 16, fontWeight: "800" }}>فتح ببصمة الإصبع</Text>
          )}
        </Pressable>

        <Pressable onPress={handleFallbackPasswordLogin} style={{ paddingVertical: 10 }}>
          <Text style={{ color: "#94A3B8", fontSize: 13, fontWeight: "600" }}>تسجيل الخروج والدخول بكلمة المرور</Text>
        </Pressable>
      </View>
    );
  }

  return <>{children}</>;
}
