import { Platform, Linking } from "react-native";
import * as SecureStore from "expo-secure-store";
export const web = Platform.OS === "web";
export const demo = web || process.env.EXPO_PUBLIC_DEMO === "1";
export const base = web
  ? ""
  : process.env.EXPO_PUBLIC_API_URL ||
    "http://10.0.2.2:" + (demo ? "3100" : "3000");
export async function session(value?: string) {
  if (web) return null;
  if (value === undefined) return SecureStore.getItemAsync("wishmate");
  if (value) await SecureStore.setItemAsync("wishmate", value);
  else await SecureStore.deleteItemAsync("wishmate");
}
export async function signIn() {
  if (demo) return "local-demo";
  const { GoogleSignin } =
    await import("@react-native-google-signin/google-signin");
  GoogleSignin.configure({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
  });
  await GoogleSignin.hasPlayServices();
  await GoogleSignin.signOut();
  const result = await GoogleSignin.signIn();
  if (!result.data?.idToken)
    throw Error("Google sign-in cancelled or not configured.");
  return result.data.idToken;
}
export async function contact() {
  const c = await import("expo-contacts/legacy");
  const p = await c.presentContactPickerAsync();
  if (!p) return null;
  return {
    name: p.name,
    phone: p.phoneNumbers?.[0]?.number?.replace(/[^+0-9]/g, ""),
    email: p.emails?.[0]?.email,
  };
}
export async function reminders(
  items: { id: string; next: string }[],
  days: number[],
) {
  const n = await import("expo-notifications");
  if (days.length) {
    await n.setNotificationChannelAsync("wishes", {
      name: "Wish reminders",
      importance: n.AndroidImportance.DEFAULT,
    });
    if (!(await n.requestPermissionsAsync()).granted)
      throw Error("Enable notification permission first.");
  }
  await n.cancelAllScheduledNotificationsAsync();
  let count = 0;
  for (const item of items)
    for (const lead of days) {
      const date = new Date(Date.parse(item.next) - lead * 86400000);
      if (date.getTime() <= Date.now()) continue;
      await n.scheduleNotificationAsync({
        identifier: item.id + "-" + lead,
        content: {
          title: "WishMate",
          body:
            "An occasion is coming up in " +
            lead +
            " day" +
            (lead === 1 ? "" : "s") +
            ".",
        },
        trigger: {
          type: n.SchedulableTriggerInputTypes.DATE,
          date,
          channelId: "wishes",
        },
      });
      count++;
    }
  return count;
}
export async function whatsapp(phone: string, body: string) {
  if (demo) throw Error("Demo only. No messages will be sent.");
  await Linking.openURL(
    "https://wa.me/" +
      phone.replace(/\D/g, "") +
      "?text=" +
      encodeURIComponent(body),
  );
}
