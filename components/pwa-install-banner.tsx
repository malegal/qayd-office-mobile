import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __qaydInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const DISMISS_KEY = "qayd_pwa_install_dismissed";

function isStandalone(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return true;
  const nav = navigator as Navigator & { standalone?: boolean };
  return Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches || nav.standalone);
}

function isIosSafari(): boolean {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function PwaInstallBanner() {
  const [visible, setVisible] = useState(false);
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (isStandalone()) return;

    AsyncStorage.getItem(DISMISS_KEY)
      .then((val) => {
        if (val !== "true") setVisible(true);
      })
      .catch(() => setVisible(true));

    if (window.__qaydInstallPrompt) {
      setPromptEvent(window.__qaydInstallPrompt);
    }

    const onReady = () => {
      if (window.__qaydInstallPrompt) {
        setPromptEvent(window.__qaydInstallPrompt);
      }
    };
    const onInstalled = () => {
      setVisible(false);
      window.__qaydInstallPrompt = null;
    };

    window.addEventListener("qayd-install-ready", onReady);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("qayd-install-ready", onReady);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!visible || Platform.OS !== "web") return null;

  const handleInstall = async () => {
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === "accepted") {
          setVisible(false);
          window.__qaydInstallPrompt = null;
          return;
        }
      } catch {
        // fallback to manual instructions
      }
    }
    setHelpOpen(true);
  };

  const dismiss = async () => {
    setVisible(false);
    await AsyncStorage.setItem(DISMISS_KEY, "true").catch(() => undefined);
  };

  const ios = isIosSafari();

  return (
    <>
      <View
        className="rounded-2xl p-3.5 mb-4 flex-row items-center justify-between"
        style={{ backgroundColor: "#101b2d", borderWidth: 1, borderColor: "#C9A24D", direction: "rtl" }}
      >
        <View className="flex-1 ml-2">
          <Text className="text-xs font-bold" style={{ color: "#C9A24D" }}>تثبيت تطبيق قيد على الهاتف</Text>
          <Text className="text-xs mt-0.5" style={{ color: "#E2E8F0" }}>
            {promptEvent ? "ثبّت التطبيق بأيقونة قيد للفتح السريع." : "أضف قيد إلى الشاشة الرئيسية بأيقونته."}
          </Text>
        </View>
        <View className="flex-row items-center" style={{ gap: 6 }}>
          <Pressable
            onPress={handleInstall}
            style={{ backgroundColor: "#C9A24D", borderRadius: 10, paddingHorizontal: 11, paddingVertical: 8 }}
          >
            <Text className="text-xs font-bold" style={{ color: "#101b2d" }}>
              {promptEvent ? "تثبيت الآن" : "طريقة التثبيت"}
            </Text>
          </Pressable>
          <Pressable onPress={dismiss} style={{ paddingHorizontal: 6, paddingVertical: 8 }}>
            <Text className="text-xs" style={{ color: "#94A3B8" }}>إخفاء</Text>
          </Pressable>
        </View>
      </View>

      <Modal visible={helpOpen} transparent animationType="fade" onRequestClose={() => setHelpOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "#0009", justifyContent: "center", padding: 22 }}>
          <View style={{ backgroundColor: "#101b2d", borderRadius: 24, padding: 20, borderWidth: 1, borderColor: "#C9A24D", direction: "rtl" }}>
            <Text style={{ color: "#C9A24D", fontSize: 18, fontWeight: "800", marginBottom: 10 }}>
              تثبيت تطبيق قيد على الشاشة الرئيسية
            </Text>
            {ios ? (
              <Text style={{ color: "#E2E8F0", fontSize: 14, lineHeight: 24 }}>
                1. اضغط على زر المشاركة في أسفل متصفح Safari.{"\n"}
                2. اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).{"\n"}
                3. اضغط «إضافة» لتظهر أيقونة قيد على هاتفك.
              </Text>
            ) : (
              <Text style={{ color: "#E2E8F0", fontSize: 14, lineHeight: 24 }}>
                1. افتح قائمة المتصفح (⋮) في أعلى يسار/يمين Chrome.{"\n"}
                2. اختر «تثبيت التطبيق» (Install app) أو «الإضافة إلى الشاشة الرئيسية».{"\n"}
                3. اضغط «تثبيت» لتظهر أيقونة قيد على هاتفك.
              </Text>
            )}
            <Pressable
              onPress={() => setHelpOpen(false)}
              style={{ marginTop: 18, backgroundColor: "#C9A24D", borderRadius: 12, paddingVertical: 11, alignItems: "center" }}
            >
              <Text style={{ color: "#101b2d", fontWeight: "800", fontSize: 14 }}>حسناً</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}
