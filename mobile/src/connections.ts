import { base, demo, web } from "./device";
import * as SecureStore from "expo-secure-store";
import { normalizedPhone } from "./Picker";

export async function gmailCode() {
  if (demo) throw Error("Use the Android build to connect Gmail.");
  if (
    !base.startsWith("https://") &&
    !/^http:\/\/(127\.0\.0\.1|localhost|10\.0\.2\.2)(:\d+)?$/.test(base)
  )
    throw Error("Use a secure API address for Gmail.");
  const { GoogleSignin } =
    await import("@react-native-google-signin/google-signin");
  GoogleSignin.configure({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
    offlineAccess: true,
    forceCodeForRefreshToken: true,
    scopes: ["https://www.googleapis.com/auth/gmail.send"],
  });
  await GoogleSignin.hasPlayServices();
  // Clear the Google chooser only. The WishMate session remains bound to its original owner.
  await GoogleSignin.signOut();
  const result = await GoogleSignin.signIn();
  if (!result.data?.serverAuthCode)
    throw Error("Gmail permission was not granted.");
  return result.data.serverAuthCode;
}

export async function setting(key: string, value?: string) {
  if (web) {
    if (value === undefined) return window.localStorage.getItem(key);
    window.localStorage.setItem(key, value);
  } else {
    if (value === undefined) return SecureStore.getItemAsync(key);
    await SecureStore.setItemAsync(key, value);
  }
}
export type Entry = {
  sourceKey: string;
  name: string;
  email?: string;
  phone?: string;
  photo?: string;
  birthDay?: number;
  birthMonth?: number;
  birthYear?: number;
};

export async function readContacts(
  device: string,
  interactive: boolean,
): Promise<Entry[]> {
  if (demo)
    return ["Noor Fatima", "Usman Tariq", "Sara Iqbal"].map((name, i) => ({
      sourceKey: device + ":fixture" + i,
      name,
      email: "sample" + i + "@example.invalid",
      birthMonth: 6,
      birthDay: 10 + i,
    }));
  const c = await import("expo-contacts/legacy");
  const permissions = await (interactive
    ? c.requestPermissionsAsync()
    : c.getPermissionsAsync());
  if (!permissions.granted)
    throw Error("Allow contact access in Android to sync selected contacts.");
  const list: Entry[] = [];
  let pageOffset = 0;
  while (true) {
    const { data, hasNextPage } = await c.getContactsAsync({
      fields: [
        c.Fields.Name,
        c.Fields.PhoneNumbers,
        c.Fields.Emails,
        c.Fields.Birthday,
        c.Fields.Image,
      ],
      pageOffset,
      pageSize: 250,
    });
    for (const p of data) {
      if (!p.id || !p.name) continue;
      let phone;
      for (const number of p.phoneNumbers ?? []) {
        try {
          phone = normalizedPhone(number.number || "", "PK") || undefined;
          if (phone) break;
        } catch {
          continue;
        }
      }
      const email = p.emails
        ?.map((v) => v.email?.trim().toLowerCase())
        .find((v) => v?.match(/^[^@\s]+@[^@\s]+\.[^@\s]+$/));
      const b = p.birthday;
      list.push({
        sourceKey: device + ":" + p.id,
        name: p.name,
        phone,
        email,
        photo: p.image?.uri,
        ...(b?.day && b.month >= 0
          ? {
              birthDay: b.day,
              birthMonth: b.month + 1,
              birthYear: (b.year ?? 0) > 0 ? b.year : undefined,
            }
          : {}),
      });
    }
    if (!hasNextPage || !data.length) break;
    pageOffset += data.length;
  }
  return list;
}
