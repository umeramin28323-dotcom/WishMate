import {alertSettings,enableAlerts,stopAlerts,syncAlerts,testAlert,watchAlerts} from "./src/alerts";
import {
  gmailCode,
  setting,
  readContacts,
  type Entry,
} from "./src/connections";
import React, { useEffect, useEffectEvent, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  useColorScheme,
  ActivityIndicator,
  StatusBar,
  KeyboardAvoidingView,
  AppState,
  Linking,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Picker, splitPhone, normalizedPhone } from "./src/Picker";
import {
  Gift,
  Settings,
  House,
  Users,
  CalendarDays,
  Mail,
  History,
  ChevronRight,
  ChevronLeft,
  Star,
  Heart,
  Check,
  RefreshCw,
} from "lucide-react-native";
import {
  web,
  demo,
  base,
  signIn,
  session,
  contact,
  whatsapp,
} from "./src/device";

type Row = Record<string, any>;
const tabs = ["Home", "People", "Events", "Messages", "History"];
const icons = [House, Users, CalendarDays, Mail, History];
const langs = ["roman-ur", "en", "ur"];
const tones = [
  "friendly",
  "funny",
  "emotional",
  "respectful",
  "formal",
  "islamic",
  "romantic",
];
const groups = ["0-4", "5-9", "10-19", "20-34", "35-49", "50+"];
const addresses = ["aap", "tum", "tu"];
const colors = ["#FFE1D3", "#D9F1E8", "#E8E0FF", "#FFEFC2"];
const dateLabel = (s: string) =>
  new Date(s + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
const pad = (v: number) => String(v).padStart(2, "0");
const time = (m: number) => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
function minutes(v: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
    throw Error("Use 24-hour time, e.g. 07:30.");
  return Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
}
const row = {
  flexDirection: "row" as const,
  alignItems: "center" as const,
  gap: 10,
};
const spread = { ...row, justifyContent: "space-between" as const };
export default function App() {
  const { tab } = useLocalSearchParams<{ tab: string }>();
  const page = tab || "Home";
  const [token, setToken] = useState(""),
    [data, setData] = useState<Row>({});
  const [form, setForm] = useState<Row>({}),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("All");
  const [month, setMonth] = useState(0),
    [day, setDay] = useState("");
  const [book, setBook] = useState<Entry[]>([]);
  const [device, setDevice] = useState("");
  const [syncInfo, setSyncInfo] = useState({ enabled: false, last: "" });
  const system = useColorScheme();
  const {
    people = [],
    events = [],
    relationships = [],
    templates = [],
    history = [],
    schedule = { items: [] },
    me = {},
    sender = {},
  } = data;
  const theme = form.screen === "Settings" ? form.theme : me.theme;
  const dark = theme === "dark" || (theme !== "light" && system === "dark");
  const bg = dark ? "#161520" : "#F7F6FB",
    card = dark ? "#242331" : "#FFFFFF",
    ink = dark ? "#FAF9FF" : "#211C36",
    muted = dark ? "#BCB9D1" : "#6F6B82";
  const brand = dark ? "#BCA6FF" : "#6541CE",
    soft = dark ? "#383053" : "#EEE9FF",
    edge = dark ? "#403C52" : "#EAE7F2";
  const box = {
    backgroundColor: card,
    borderRadius: 20,
    padding: 17,
    gap: 12,
    borderWidth: 1,
    borderColor: edge,
  };
  const txt = (s: React.ReactNode, size = 15, color = ink, bold = false) => (
    <Text
      style={{
        fontSize: size,
        color,
        fontWeight: bold ? "700" : "400",
        lineHeight: Math.round(size * 1.38),
      }}
    >
      {s}
    </Text>
  );
  const title = (s: string) => txt(s, 23, ink, true);
  const sub = (s: string) => txt(s, 13, muted);
  const btn = (s: string, fn: () => void, primary = true) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={fn}
      style={({ pressed }) => ({
        backgroundColor: primary ? "#6742D6" : soft,
        paddingHorizontal: 15,
        paddingVertical: 12,
        borderRadius: 14,
        alignItems: "center",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {txt(s, 14, primary ? "white" : brand, true)}
    </Pressable>
  );
  const link = (s: string, fn: () => void) => (
    <Pressable accessibilityRole="button" hitSlop={6} onPress={fn}>
      {txt(s, 14, brand, true)}
    </Pressable>
  );
  const input = (
    name: string,
    value: string,
    change: (s: string) => void,
    placeholder = "",
    multi = false,
  ) => (
    <View style={{ gap: 5 }}>
      {txt(name, 13, muted, true)}
      <TextInput
        accessibilityLabel={name}
        value={value}
        onChangeText={change}
        autoCapitalize="none"
        multiline={multi}
        placeholder={placeholder}
        placeholderTextColor={muted}
        style={{
          minHeight: multi ? 95 : 46,
          borderColor: edge,
          borderWidth: 1,
          borderRadius: 12,
          backgroundColor: bg,
          padding: 12,
          color: ink,
          fontSize: 16,
        }}
      />
    </View>
  );
  const patch = (delta: Row) => {
    if (
      form.screen === "Event" &&
      ("date" in delta || "community" in delta || "kind" in delta)
    )
      delta.confirmed = false;
    setForm({ ...form, ...delta, preview: undefined, review: undefined });
    setNote("");
  };
  const field = (key: string, label: string, hint = "", multi = false) =>
    input(
      label,
      String(form[key] ?? ""),
      (v) => patch({ [key]: v }),
      hint,
      multi,
    );
  const palette = { card, bg, ink, brand, muted, edge };
  const zonePicker = (label: string) => (
    <View style={{ gap: 5 }}>
      {txt(label, 13, muted, true)}
      <Picker
        title={label}
        palette={palette}
        value={form.zone}
        change={(zone) => patch({ zone })}
      />
    </View>
  );
  const chips = (
    values: string[],
    value: string | string[],
    select: (s: string) => void,
    labels?: string[],
  ) => (
    <View style={{ ...row, flexWrap: "wrap", gap: 7 }}>
      {values.map((v, i) => {
        const on = Array.isArray(value) ? value.includes(v) : v === value;
        return (
          <Pressable
            key={v}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => select(v)}
            style={{
              borderRadius: 15,
              paddingVertical: 9,
              paddingHorizontal: 12,
              backgroundColor: on ? "#6742D6" : soft,
            }}
          >
            {txt(labels?.[i] || v, 13, on ? "white" : brand, true)}
          </Pressable>
        );
      })}
    </View>
  );
  const choose = (
    key: string,
    label: string,
    values: string[],
    labels?: string[],
  ) => (
    <View style={{ gap: 6 }}>
      {sub(label)}
      {chips(values, form[key], (v) => patch({ [key]: v }), labels)}
    </View>
  );
  const ids = (xs: Row[]) => xs.map((x) => x.id);
  const names = (xs: Row[]) => xs.map((x) => x.name);
  const get = (xs: Row[], id: string) => xs.find((x) => x.id === id);
  const select = (key: string, label: string, xs: Row[]) =>
    choose(key, label, ids(xs), names(xs));
  const task = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      await fn();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setBook([]);
    setDevice("");
    setSyncInfo({ enabled: false, last: "" });
    setToken("");
    setData({});
    setForm({});
    setSearch("");
    setFilter("All");
    setDay("");
    setMonth(0);
    void session("");
  };
  async function api(
    path: string,
    method = "GET",
    body?: unknown,
    key = token,
  ) {
    const res = await fetch(base + "/v1/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (path === "whatsapp" && method === "GET" && res.status === 404) return { unavailable: true };
    if (path === "personal" && res.status === 404) return { state: "disabled" };
    if (path === "whatsapp/plans" && res.status === 409)
      throw Error("This wish changed or is already reserved. Refresh before continuing.");
    if (path === "whatsapp/queue" && res.status === 409)
      throw Error("Queue changed. Refresh before continuing.");
    if (res.status === 401) {
      reset();
      throw Error("Sign in again to continue.");
    }
    const raw = await res.text();
    let result;
    try {
      result = JSON.parse(raw);
    } catch {
      result = null;
    }
    if (!res.ok)
      throw Error(
        result?.[0]?.message ||
          result?.error ||
          (
            {
              409: "Duplicate entry or item still in use.",
              422: "No matching message. Check language, age and placeholders.",
              400: "Check the form fields and dates.",
              503: "Google login is not configured.",
            } as Row
          )[res.status] ||
          "Request failed (" + res.status + ")",
      );
    return result;
  }
  async function load(key = token) {
    const keys = [
      "me",
      "people",
      "relationships",
      "events",
      "templates",
      "history",
      "schedule",
      "sender",
      "gmail",
      ...(!demo ? ["whatsapp"] : []),
    ];
    const values = await Promise.all(
      keys.map((k) => api(k, "GET", undefined, key)),
    );
    setData(Object.fromEntries(keys.map((k, i) => [k, values[i]])));
    if (!demo) void syncAlerts(values[0].id).catch(() => {});
    setToken(key);
  }
  const restore = useEffectEvent((key: string) => task(() => load(key)));
  useEffect(() => {
    let mounted = true;
    session()
      .then((key) => {
        if (mounted && key) void restore(key);
      })
      .catch(() => setNote("Unable to load saved sign-in."));
    return () => {
      mounted = false;
    };
  }, []);
  const login = () =>
    task(async () => {
      const result = await api("auth/google", "POST", {
        idToken: await signIn(),
      });
      await load(result.accessToken);
      await session(result.accessToken);
    });
  const go = (next: string) => {
    setForm({});
    setNote("");
    setSearch("");
    setFilter("All");
    router.setParams({ tab: next });
  };
  const open = (screen: string, item: Row = {}) => {
    setNote("");
    setForm({ ...item, screen });
  };
  const save = (path: string, method: string, body?: unknown) =>
    task(async () => {
      await api(path, method, body);
      await load();
      setForm({});
      setNote(method === "DELETE" ? "Removed" : "Saved");
    });
  const today = (schedule.now || new Date().toISOString()).slice(0, 10);
  const items: Row[] = schedule.items;
  const upcoming = items
    .filter((a) => a.next)
    .sort((a, b) => a.next.localeCompare(b.next));
  const delta = (s: string) =>
    Math.round((Date.parse(s) - Date.parse(today)) / 86400000);
  const label = (s: string) =>
    delta(s) === 0 ? "Today" : delta(s) === 1 ? "Tomorrow" : dateLabel(s);
  const newPerson = (p: Row = {}) =>
    open("Person", {
      relationshipId:
        relationships.find((r: Row) => r.name === "Friend")?.id ||
        relationships[0]?.id,
      gender: "unknown",
      language: me.language,
      zone: me.zone,
      address: "auto",
      tone: "auto",
      ...p,
      ...splitPhone(p.phone),
    });
  const assign = (personId?: string, eventId = events[0]?.id) =>
    open("Assign", {
      eventId,
      people: personId ? [personId] : [],
      time: time(get(events, eventId)?.minute ?? 0),
      scope: "Selected",
      channels: [],
    });
  const avatar = (name: string, i: number) => (
    <View
      style={{
        backgroundColor: colors[i % 4],
        width: 45,
        height: 45,
        borderRadius: 23,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {txt(
        name
          .split(" ")
          .map((v) => v[0])
          .join("")
          .slice(0, 2)
          .toUpperCase(),
        15,
        "#483454",
        true,
      )}
    </View>
  );
  const personRow = (p: Row, i: number, a?: Row) => (
    <Pressable
      key={a?.id || p.id}
      onPress={() => newPerson(p)}
      style={{ ...row, paddingVertical: 7 }}
    >
      {avatar(p.name, i)}
      <View style={{ flex: 1 }}>
        <View style={row}>
          {txt(p.name, 15, ink, true)}
          {p.favourite && <Star size={14} fill="#E9A223" color="#E9A223" />}
        </View>
        {sub(
          a
            ? get(events, a.eventId)?.name + " · " + time(a.minute)
            : p.paused
              ? "Paused"
              : get(relationships, p.relationshipId)?.name,
        )}
      </View>
      {a ? (
        txt(label(a.local), 13, delta(a.local) < 2 ? brand : muted, true)
      ) : (
        <ChevronRight color={muted} size={17} />
      )}
    </Pressable>
  );
  const setup = (s: string) => task(async () => {
    const prefs = await alertSettings(me.id);
    open(s, { ...me, senderName: sender.senderName, alertOn: !!prefs,
      days: prefs?.leads ?? ["10"], successAlerts: prefs?.success ?? false,
      lastAlert: prefs?.last });
  });
  const updateAlerts = () => task(async () => {
    const count = await enableAlerts(me.id, {leads:form.days, success:!!form.successAlerts},
      async () => (await api("alerts", "POST")).token);
    patch({alertOn:true,lastAlert:Date.now()});
    setNote("Notifications on. " + count + " reminders scheduled.");
  });
  const greeting = (
    <View style={spread}>
      <View style={row}>
        <View
          style={{ backgroundColor: "#6943D7", padding: 8, borderRadius: 13 }}
        >
          <Gift color="white" size={21} />
        </View>
        {txt("WishMate", 21, ink, true)}
      </View>
      {token ? (
        <View style={{ ...row, gap: 20 }}>
          <Pressable
            accessibilityLabel="Refresh"
            hitSlop={7}
            onPress={() => task(() => load())}
          >
            <RefreshCw color={muted} size={19} />
          </Pressable>
          <Pressable
            accessibilityLabel="Settings"
            hitSlop={7}
            onPress={() => setup("Settings")}
          >
            <Settings color={ink} size={23} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
  const hero = (intro = false) => (
    <View
      style={{
        backgroundColor: "#6540CB",
        padding: 22,
        borderRadius: 26,
        overflow: "hidden",
        gap: 8,
        minHeight: 176,
        justifyContent: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          right: -40,
          top: -25,
          width: 184,
          height: 184,
          borderRadius: 92,
          backgroundColor: "#7953DB",
        }}
      />
      <View
        style={{
          position: "absolute",
          right: 24,
          transform: [{ rotate: "14deg" }],
        }}
      >
        <Gift size={82} strokeWidth={1.55} color="#FFDB9A" />
        <Heart size={18} fill="#FFACBC" color="#FFACBC" />
      </View>
      {txt(
        intro
          ? "A LITTLE REMINDER"
          : new Date(today + "T12:00:00")
              .toLocaleDateString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "short",
              })
              .toUpperCase(),
        12,
        "#E7DEFF",
        true,
      )}
      <View style={{ maxWidth: "68%" }}>
        {txt(
          intro
            ? "Make every wish personal."
            : upcoming.filter((a) => a.local === today).length +
                " to celebrate today",
          26,
          "white",
          true,
        )}
      </View>
      {txt(
        intro
          ? "Birthdays, Eid & more"
          : upcoming.filter((a) => delta(a.local) > 0 && delta(a.local) <= 7)
              .length + " more in the next 7 days",
        13,
        "#F4EFFF",
      )}
    </View>
  );
  const home = (
    <>
      {hero()}
      <View style={row}>
        {[
          ["Add person", Users],
          ["Assign event", CalendarDays],
        ].map(([name, Icon]: any, i) => (
          <Pressable
            key={name}
            onPress={() => (i ? assign() : newPerson())}
            style={{
              ...box,
              ...row,
              flex: 1,
              padding: 13,
              justifyContent: "center",
            }}
          >
            <Icon size={18} color={brand} />
            {txt(name, 14, brand, true)}
          </Pressable>
        ))}
      </View>
      <View style={spread}>
        {title("Coming up")}
        {link("Calendar", () => go("Events"))}
      </View>
      <View style={box}>
        {upcoming
          .slice(0, 5)
          .map((a, i) => personRow(get(people, a.personId)!, i, a))}
        {!upcoming.length && sub("Add a person and assign an event to start.")}
      </View>
      <View style={spread}>
        {title("Delivery")}
        {link("History", () => go("History"))}
      </View>
      <View style={box}>
        {sub(
          data.gmail?.enabled
            ? "Latest 50 wishes"
            : "Latest 50 wishes · simulated email",
        )}
        {["email", "whatsapp"].map((c) => (
          <View key={c} style={spread}>
            {txt(c === "email" ? "Email accepted" : "WhatsApp pending")}
            {txt(
              history
                .flatMap((w: Row) => w.deliveries)
                .filter(
                  (d: Row) =>
                    d.channel === c &&
                    (c === "email" ? d.status === "accepted" : ["manual", "bridge", "draft_open"].includes(d.status)),
                ).length,
              16,
              brand,
              true,
            )}
          </View>
        ))}
      </View>
      {demo &&
        btn(
          "Run demo scheduler",
          () =>
            task(async () => {
              const res = await fetch(base + "/demo/tick", {
                method: "POST",
                headers: { "X-Demo": "1" },
              });
              if (!res.ok) throw Error("Scheduler unavailable");
              const v = await res.json();
              await load();
              setNote(v.attempted + " mock attempts");
            }),
          false,
        )}
    </>
  );
  const peopleList = (
    <>
      <View style={spread}>
        {title("People")}
        {btn("+ Add person", () => newPerson())}
      </View>
      {input("Search", search, setSearch, "Name, phone or email")}
      {chips(["All", "Favourites", "Paused"], filter, setFilter)}
      <View style={box}>
        {people
          .filter(
            (p: Row) =>
              (filter === "All" ||
                (filter === "Paused" ? p.paused : p.favourite)) &&
              [p.name, p.email, p.phone, p.nickname]
                .join(" ")
                .toLowerCase()
                .includes(search.toLowerCase()),
          )
          .map((p: Row, i: number) => personRow(p, i))}
        {link("Manage relationships", () => open("Relationships"))}
      </View>
      {btn("Import & sync contacts", () => open("Contact sync"), false)}
      {!web &&
        btn(
          "Pick a phone contact",
          () =>
            task(async () => {
              const p = await contact();
              if (p) newPerson(p);
            }),
          false,
        )}
    </>
  );
  const first = new Date(today + "T12:00:00");
  first.setDate(1);
  first.setMonth(first.getMonth() + month);
  const shown = first.getFullYear() + "-" + pad(first.getMonth() + 1);
  const length = new Date(
    first.getFullYear(),
    first.getMonth() + 1,
    0,
  ).getDate();
  const calendar = (
    <View style={box}>
      <View style={spread}>
        <Pressable
          accessibilityLabel="Previous month"
          onPress={() => {
            setMonth(month - 1);
            setDay("");
          }}
        >
          <ChevronLeft color={brand} />
        </Pressable>
        {txt(
          first.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
          17,
          ink,
          true,
        )}
        <Pressable
          accessibilityLabel="Next month"
          onPress={() => {
            setMonth(month + 1);
            setDay("");
          }}
        >
          <ChevronRight color={brand} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {["S", "M", "T", "W", "T", "F", "S"].map((s, i) => (
          <View key={i} style={{ width: "14.28%", alignItems: "center" }}>
            {sub(s)}
          </View>
        ))}
        {Array.from({ length: length + first.getDay() }, (_, i) => {
          const n = i - first.getDay() + 1,
            d = shown + "-" + pad(n),
            selected = d === day,
            has = upcoming.some((a) => a.local === d);
          return (
            <Pressable
              key={d}
              disabled={n < 1}
              onPress={() => setDay(selected ? "" : d)}
              style={{
                width: "14.28%",
                height: 39,
                borderRadius: 13,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor: selected
                  ? "#6742D6"
                  : d === today
                    ? soft
                    : card,
              }}
            >
              {n > 0 && txt(n, 14, selected ? "white" : ink, has)}
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: has
                    ? selected
                      ? "white"
                      : brand
                    : "transparent",
                }}
              />
            </Pressable>
          );
        })}
      </View>
      {upcoming
        .filter((a) => (day ? a.local === day : a.local.startsWith(shown)))
        .map((a, i) => personRow(get(people, a.personId)!, i, a))}
      {day &&
        !upcoming.some((a) => a.local === day) &&
        sub("No upcoming wishes on this date.")}
    </View>
  );
  const eventList = (
    <>
      <View style={spread}>
        {title("Calendar")}
        {btn("Assign event", () => assign())}
      </View>
      {calendar}
      <View style={spread}>
        {title("Events")}
        {link("+ New event", () =>
          open("Event", {
            kind: "custom",
            time: "00:00",
            confirmed: true,
            active: true,
          }),
        )}
      </View>
      {events.map((e: Row) => (
        <View key={e.id} style={{ ...box, ...spread }}>
          <Pressable
            style={{ flex: 1 }}
            onPress={() => open("Event", { ...e, time: time(e.minute) })}
          >
            {txt(e.name, 16, ink, true)}
            {sub(
              (e.active
                ? e.confirmed
                  ? e.annual
                    ? "Annual"
                    : e.date
                  : "Awaiting confirmation"
                : "Disabled") +
                " · " +
                time(e.minute),
            )}
          </Pressable>
          {link("Assign", () => assign(undefined, e.id))}
        </View>
      ))}
    </>
  );
  const languages = ["Roman Urdu", "English", "Urdu"];
  const editMessage = (t: Row = {}) =>
    open("Template", {
      language: me.language,
      eventId: events[0]?.id,
      tone: "all",
      address: "all",
      gender: "all",
      ageGroup: "all",
      active: true,
      ...t,
    });
  const library = (
    <>
      <View style={spread}>
        {title("Messages")}
        {btn("+ Template", () => editMessage())}
      </View>
      {chips(["All", ...langs], filter, setFilter, ["All", ...languages])}
      {input("Search library", search, setSearch, "Event or message")}
      {templates
        .filter(
          (t: Row) =>
            (filter === "All" || t.language === filter) &&
            (t.body + " " + get(events, t.eventId)?.name)
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .map((t: Row) => (
          <Pressable key={t.id} onPress={() => editMessage(t)} style={box}>
            <View style={spread}>
              {txt(get(events, t.eventId)?.name, 14, brand, true)}
              {sub(
                t.active ? languages[langs.indexOf(t.language)] : "Inactive",
              )}
            </View>
            {txt(t.body)}
            {t.personId && sub("Only for " + get(people, t.personId)?.name)}
          </Pressable>
        ))}
    </>
  );
  const showPlans = () => task(async () => {
    const plans = await api("whatsapp/plans");
    open("Schedule in WhatsApp", { plans });
  });
  const planAction = (item: Row, action: "open" | "confirm" | "release") =>
    task(async () => {
      const result = await api("whatsapp/plans", "POST", action === "open"
        ? { action, assignmentId: item.assignmentId, next: item.next, phone: item.phone }
        : { action, id: item.id });
      const plans = await api("whatsapp/plans");
      open("Schedule in WhatsApp", { plans });
      if (action === "open") {
        try {
          await whatsapp(result.phone, result.body);
        } catch {
          setNote("WhatsApp did not open. Restore this wish if it was not scheduled.");
        }
      }
      const history = await api("history");
      setData((previous) => ({ ...previous, history }));
    });
  const plansScreen = () => (
    <>
      <View style={box}>
        {txt("Next 14 days", 20, ink, true)}
        {sub("Choose a wish to open personal WhatsApp. Check the account and chat. Press and hold Send, choose the phone time below and confirm. A short tap sends immediately.")}
        {sub("Return here to mark it scheduled. If scheduling is unavailable, restore the wish and use the queue when due.")}
        {btn("Refresh wishes", showPlans, false)}
      </View>
      {!form.plans.length && sub("No upcoming WhatsApp wishes in the next 14 days. Assign a confirmed event with the WhatsApp channel to a contact.")}
      {form.plans.map((item: Row) => (
        <View key={item.id} style={box}>
          {txt(item.name + " · " + item.event, 17, ink, true)}
          {sub(item.phone)}
          {txt(new Date(item.next).toLocaleString("en-GB", {
            day: "numeric", month: "short", year: "numeric",
            hour: "2-digit", minute: "2-digit", hour12: true,
          }), 18, brand, true)}
          {sub("Phone time · " + Intl.DateTimeFormat().resolvedOptions().timeZone)}
          {!!item.body && txt(item.body)}
          {item.status === "available" ? (
            btn("Open draft in WhatsApp", () => planAction(item, "open"))
          ) : (
            <>
              {item.status === "wa_review" ? (
                <>
                  {sub("Check Scheduled messages in WhatsApp. This wish is on hold to avoid a duplicate.")}
                  {btn("I scheduled it", () => planAction(item, "confirm"))}
                </>
              ) : txt("Marked scheduled by you", 15, brand, true)}
              {sub("WishMate cannot cancel or edit messages inside WhatsApp. Remove the schedule there before restoring here.")}
              {btn("Not scheduled or cancelled · Restore", () => planAction(item, "release"), false)}
            </>
          )}
        </View>
      ))}
    </>
  );
  const showQueue = () => task(async () => {
    const queue = await api("whatsapp/queue");
    open("WhatsApp queue", { queue });
  });
  const queueAction = (action: "open" | "sent" | "skipped" | "return") =>
    task(async () => {
      const { id, phone } = form.queue.item;
      const queue = await api("whatsapp/queue", "POST", { id, phone, action });
      open("WhatsApp queue", { queue });
      if (action === "open") {
        try {
          await whatsapp(queue.item.phone, queue.item.body);
        } catch {
          setNote("Could not open WhatsApp. Choose Not sent to restore the draft.");
        }
      } else {
        const history = await api("history");
        setData((previous) => ({ ...previous, history }));
      }
    });
  const outbox = () => {
    const { count, item } = form.queue;
    return (
      <View style={box}>
        <View style={spread}>
          {txt(count + " pending", 19, ink, true)}
          {btn("Refresh", showQueue, false)}
        </View>
        {!item ? sub("No pending WhatsApp drafts. New wishes appear here when due.") : (
          <>
            {txt(item.name, 20, ink, true)}
            {sub(item.phone + " · " + item.date)}
            {sub(item.occasion)}
            {txt(item.body)}
            {item.status === "draft_open" ? (
              <>
                {sub("Check the chat before continuing. WishMate cannot tell whether you tapped Send.")}
                {btn("I sent it · Next", () => queueAction("sent"))}
                {btn("Not sent · Restore draft", () => queueAction("return"), false)}
              </>
            ) : (
              <>
                {sub("Review the recipient and tap Send in WhatsApp. Return here to confirm.")}
                {btn("Open WhatsApp draft", () => queueAction("open"))}
                {btn("Skip this wish", () => queueAction("skipped"), false)}
              </>
            )}
          </>
        )}
      </View>
    );
  };
  const logs = (
    <>
      {title("Wish history")}
      {!demo && btn("Schedule in WhatsApp", showPlans, false)}
      {!demo && btn("WhatsApp queue", showQueue, false)}
      {sub(
        data.gmail?.enabled
          ? "Latest 50 wishes"
          : "Latest 50 wishes · simulated email",
      )}
      {!history.length && sub("Your scheduled wishes will appear here.")}
      {history.map((w: Row) => {
        const p = get(people, w.assignment.personId);
        return (
          <View key={w.id} style={box}>
            <View style={spread}>
              {txt(p?.name || "Contact", 17, ink, true)}
              {sub(w.localDate)}
            </View>
            {sub(get(events, w.assignment.eventId)?.name)}
            {txt(w.body || "A matching message is needed.")}
            {w.issue &&
              p &&
              btn("Write a message", () =>
                editMessage({
                  eventId: w.assignment.eventId,
                  personId: p.id,
                  language: p.language,
                }),
              )}
            {w.deliveries.map((d: Row) => (
              <View key={d.id} style={{ gap: 7 }}>
                {txt(
                  (d.channel === "email" ? "Email" : "WhatsApp") +
                    " · " +
                    (d.status === "manual" ? "Not sent · manual draft" : d.status === "wa_review" ? "Check WhatsApp schedule" : d.status === "wa_planned" ? "Marked scheduled by you" : d.status === "user_sent" ? "Marked sent by you" : d.status === "draft_open" ? "Awaiting confirmation" : d.status) +
                    (["manual", "draft_open", "user_sent", "skipped"].includes(d.status) || !d.attempts ? "" : " · " + d.attempts + " attempts"),
                  13,
                  brand,
                  true,
                )}
                {d.status === "draft_open" && sub("Check this chat before sending again.")}
                {d.status === "manual" && !demo && link("Review WhatsApp queue", showQueue)}
                {d.status === "failed" &&
                  btn(
                    "Retry",
                    () => save("retry", "POST", { deliveryId: d.id }),
                    false,
                  )}
              </View>
            ))}
          </View>
        );
      })}
    </>
  );
  const toggle = (key: string, label: string) => (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!form[key] }}
      onPress={() => patch({ [key]: !form[key] })}
      style={row}
    >
      <View
        style={{
          width: 23,
          height: 23,
          borderRadius: 7,
          backgroundColor: form[key] ? "#6742D6" : soft,
          borderWidth: 1,
          borderColor: brand,
        }}
      >
        {form[key] && <Check size={20} color="white" />}
      </View>
      {txt(label)}
    </Pressable>
  );
  const multi = (key: string, values: string[], labels?: string[]) =>
    chips(
      values,
      form[key] || [],
      (v) =>
        patch({
          [key]: form[key].includes(v)
            ? form[key].filter((x: string) => x !== v)
            : [...form[key], v],
        }),
      labels,
    );
  const remove = (path: string) =>
    form.confirmDelete
      ? btn("Confirm permanent deletion", () => save(path, "DELETE"))
      : link("Delete with wish history", () => patch({ confirmDelete: true }));
  const personForm = () => {
    const id = form.id;
    const fields = [
      "name",
      "nickname",
      "email",
      "phone",
      "relationshipId",
      "gender",
      "language",
      "zone",
      "tone",
      "address",
      "ageGroup",
      "birthDay",
      "birthMonth",
      "birthYear",
      "favourite",
      "paused",
      "leapMarch",
    ];
    const submit = () => {
      const values = Object.fromEntries(
        fields
          .filter((k) => form[k] !== undefined)
          .map((k) => [
            k,
            form[k] === ""
              ? null
              : k.startsWith("birth") && form[k] != null
                ? Number(form[k])
                : form[k],
          ]),
      );
      try {
        values.phone = normalizedPhone(form.phone, form.country);
      } catch {
        setNote("Check the WhatsApp number and country code.");
        return;
      }
      save(id ? "people/" + id : "people", id ? "PATCH" : "POST", values);
    };
    return (
      <>
        {id && (
          <View style={box}>
            <View style={spread}>
              {txt("Assigned events", 16, ink, true)}
              {link("+ Assign", () => assign(id))}
            </View>
            {items
              .filter((a) => a.personId === id)
              .map((a) => (
                <View key={a.id} style={{ gap: 6 }}>
                  {txt(
                    get(events, a.eventId)?.name +
                      " · " +
                      (a.local || "Not scheduled"),
                  )}
                  {a.local &&
                    link("Preview wish", () =>
                      open("Preview", { assignmentId: a.id, date: a.local }),
                    )}
                  {link("Edit assignment", () =>
                    open("Assign", {
                      assignmentId: a.id,
                      scope: "Selected",
                      people: [id],
                      eventId: a.eventId,
                      time: time(a.minute),
                      channels: a.channels,
                      personalDate: a.personalDate,
                      active: a.active,
                    }),
                  )}
                </View>
              ))}
          </View>
        )}
        <View style={box}>
          {field("name", "Full name")}
          {field("nickname", "Nickname")}
          <View style={{ gap: 5 }}>
            {txt("WhatsApp number", 13, muted, true)}
            <View style={row}>
              <Picker
                country
                title="Country code"
                value={form.country}
                palette={palette}
                change={(country) => patch({ country })}
              />
              <TextInput
                accessibilityLabel="WhatsApp number"
                keyboardType="phone-pad"
                autoComplete="tel"
                value={form.phone}
                placeholder={
                  form.country === "PK" ? "0300 1234567" : "Phone number"
                }
                placeholderTextColor={muted}
                onChangeText={(phone) =>
                  patch(
                    /^(\+|00)/.test(phone) && phone.length > 7
                      ? splitPhone(phone)
                      : { phone },
                  )
                }
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 46,
                  borderColor: edge,
                  borderWidth: 1,
                  borderRadius: 12,
                  backgroundColor: bg,
                  padding: 12,
                  color: ink,
                  fontSize: 16,
                }}
              />
            </View>
          </View>
          {field("email", "Email")}
          {select("relationshipId", "Relationship", relationships)}
          {choose("gender", "Gender", ["unknown", "female", "male", "other"])}
          {toggle("favourite", "Favourite")}
          {toggle("paused", "Pause all wishes")}
        </View>
        <View style={box}>
          {txt("Birthday", 17, ink, true)}
          <View style={row}>
            {["Day", "Month", "Year"].map((k) => (
              <View key={k} style={{ flex: 1 }}>
                {field("birth" + k, k, k === "Year" ? "Optional" : "")}
              </View>
            ))}
          </View>
          {!form.birthYear &&
            choose("ageGroup", "Manual age group", groups.concat("unknown"))}
          {toggle("leapMarch", "Use 1 March for leap birthdays")}
        </View>
        <View style={box}>
          {choose("language", "Language", langs, languages)}
          {zonePicker("Time zone")}
          {choose("tone", "Tone", ["auto", ...tones])}
          {choose("address", "Address", ["auto", ...addresses])}
        </View>
        {btn("Save person", submit)}
        {id && remove("people/" + id)}
      </>
    );
  };
  const assignmentForm = () => {
    const event = get(events, form.eventId);
    const usesWhatsApp = !form.channels.length || form.channels.includes("whatsapp");
    const deliveryHint = !usesWhatsApp || demo ? "" : event?.kind === "birthday"
      ? "Automatic WhatsApp sending requires a linked account and approval for each birthday contact."
      : "WhatsApp drafts need your confirmation. Assigning this event does not send a message automatically.";
    const submit = () =>
      task(async () => {
        const payload = {
          eventId: form.eventId,
          minute: minutes(form.time),
          active: form.active !== false,
          ...(form.scope === "All"
            ? { all: true }
            : form.scope === "Relationship"
              ? { relationshipId: form.relationshipId }
              : { people: form.people }),
          channels: form.channels.length ? form.channels : undefined,
          personalDate:
            event?.kind === "anniversary" ? form.personalDate : undefined,
        };
        if (!form.review) {
          const review = await api("bulk-assign", "POST", {
            ...payload,
            preview: true,
          });
          setForm({ ...form, review });
          return;
        }
        await api("bulk-assign", "POST", payload);
        await load();
        setForm({});
        setNote(("Assignments saved. " + deliveryHint).trim());
      });
    return (
      <View style={box}>
        {!form.assignmentId && (
          <>
            {chips(
              ids(events),
              form.eventId,
              (id) =>
                patch({ eventId: id, time: time(get(events, id)?.minute) }),
              names(events),
            )}
            {choose("scope", "Recipients", ["Selected", "Relationship", "All"])}
            {form.scope === "Selected"
              ? multi("people", ids(people), names(people))
              : form.scope === "Relationship"
                ? select("relationshipId", "Group", relationships)
                : sub("All contacts")}
          </>
        )}
        {field("time", "Local time", "07:00")}
        {event?.kind === "anniversary" &&
          field("personalDate", "Anniversary date", "YYYY-MM-DD")}
        {sub("Channels · leave empty for defaults")}
        {multi("channels", ["email", "whatsapp"])}
        {!!deliveryHint && sub(deliveryHint)}
        {form.assignmentId && toggle("active", "Enabled")}
        {form.review?.map((v: Row) => (
          <View key={v.personId}>
            {txt(get(people, v.personId)?.name)}
            {sub(
              v.missing.length
                ? "Missing " + v.missing.join(", ")
                : v.duplicate
                  ? "Update existing"
                  : "Ready",
            )}
          </View>
        ))}
        {!form.review?.some((v: Row) => v.missing.length) &&
          btn(form.review ? "Save assignments" : "Review recipients", submit)}
        {form.assignmentId && remove("assignments/" + form.assignmentId)}
      </View>
    );
  };
  const templateForm = () => {
    const list = items.filter(
      (a) =>
        a.eventId === form.eventId &&
        (!form.personId || a.personId === form.personId),
    );
    const body = Object.fromEntries(
      [
        "eventId",
        "language",
        "body",
        "tone",
        "address",
        "gender",
        "ageGroup",
        "active",
        "relationshipId",
        "personId",
      ].map((k) => [
        k,
        form[k] || (k === "active" ? false : form[k] === "" ? null : form[k]),
      ]),
    );
    return (
      <View style={box}>
        {select("eventId", "Occasion", events)}
        {choose("language", "Language", langs, languages)}
        {field("body", "Message", "Happy birthday, {{Nickname}}!", true)}
        {sub(
          "Use {{FullName}}, {{Nickname}}, {{Age}}, {{Relationship}} or {{SenderName}}.",
        )}
        {choose(
          "personId",
          "Personal override",
          ["", ...ids(people)],
          ["Anyone", ...names(people)],
        )}
        {choose(
          "relationshipId",
          "Relationship",
          ["", ...ids(relationships)],
          ["All", ...names(relationships)],
        )}
        {choose("tone", "Tone", ["all", ...tones])}
        {choose("address", "Address", ["all", ...addresses])}
        {choose("ageGroup", "Age group", ["all", ...groups])}
        {choose("gender", "Gender", ["all", "male", "female", "other"])}
        {toggle("active", "Active")}
        {list.map((a) => (
          <View key={a.id}>
            {btn(
              "Preview for " + get(people, a.personId)?.name,
              () =>
                task(async () => {
                  const preview = await api("preview", "POST", {
                    assignmentId: a.id,
                    date: a.local || today,
                    draft: body,
                  });
                  setForm({ ...form, preview });
                }),
              false,
            )}
          </View>
        ))}
        {!list.length && sub("Assign this event to a person to preview.")}
        {form.preview && txt(form.preview.body, 17, brand, true)}
        {btn("Save template", () =>
          save(
            form.id ? "templates/" + form.id : "templates",
            form.id ? "PATCH" : "POST",
            body,
          ),
        )}
      </View>
    );
  };
  const eventForm = () => {
    const shared = ["eid-fitr", "eid-adha", "ramadan"].includes(form.kind);
    const dated = shared || form.kind === "custom";
    return (
      <View style={box}>
        {field("name", "Event name")}
        {!form.id &&
          choose("kind", "Type", ["custom", "eid-fitr", "eid-adha", "ramadan"])}
        {dated && field("date", "Date", "YYYY-MM-DD")}
        {shared && field("community", "Community")}
        {field("time", "Default local time", "07:00")}
        {shared && toggle("confirmed", "Date confirmed")}
        {form.id &&
          dated &&
          !form.annual &&
          toggle("newOccurrence", "New occurrence, not a correction")}
        {!form.id && !shared && toggle("annual", "Repeat yearly")}
        {toggle("active", "Enabled")}
        {btn("Save event", () =>
          task(async () => {
            const v = {
              name: form.name,
              minute: minutes(form.time),
              active: form.active,
              ...(dated ? { date: form.date || null } : {}),
              ...(shared
                ? {
                    community: form.community || null,
                    confirmed: !!form.confirmed,
                  }
                : {}),
              ...(form.id
                ? { newOccurrence: form.newOccurrence }
                : { kind: form.kind, annual: !shared && !!form.annual }),
            };
            await api(
              form.id ? "events/" + form.id : "events",
              form.id ? "PATCH" : "POST",
              v,
            );
            await load();
            setForm({});
            setNote("Event saved");
          }),
        )}
      </View>
    );
  };
  const gmail = data.gmail || {};
  const account = gmail.link;
  function testNumber(value: string | undefined, label: string) {
    if (!value?.trim()) throw Error("Enter " + label + ".");
    try {
      const phone = normalizedPhone(value, "PK");
      if (phone) return phone;
    } catch {
      // Show which input needs correction.
    }
    throw Error("Check " + label + " and its country code.");
  }
  const showPersonal = (result: Row) =>
    open("Personal WhatsApp", { device: result, approved: result.approved || [], pairCode: result.code });
  const personalAction = (method = "GET") => task(async () => {
    const body = method === "POST"
      ? { phone: testNumber(form.personalNumber, "your secondary WhatsApp number") }
      : method === "PATCH" ? { approved: form.approved } : undefined;
    const result = await api("personal", method, body);
    if (method === "GET" && result.state === "pairing") result.code = form.pairCode;
    showPersonal(result);
  });
  const personalScreen = () => {
    const d = form.device;
    const eligible = people.filter((p: Row) => p.phone && !p.paused && p.phone !== d.phone &&
      items.some((a) => a.personId === p.id && a.active && a.channels.includes("whatsapp") &&
        get(events, a.eventId)?.kind === "birthday"));
    return (
      <View style={box}>
        {txt("Automatic birthday wishes", 19, ink, true)}
        {sub("Unofficial WhatsApp connection. Your account may be restricted. Use a secondary number and only select friends who agreed. The server holds encrypted linked-device credentials.")}
        {d.state === "disabled" ? (
          <>
            {sub("Server setup required. This is your WishMate account ID.")}
            <Text selectable style={{color: ink}}>{me.id}</Text>
            {btn("Check server setup", () => personalAction())}
          </>
        ) : d.state === "unlinked" ? (
          <>
            {field("personalNumber", "Secondary WhatsApp number", "03 or +country code")}
            {btn("Get WhatsApp linking code", () => personalAction("POST"))}
            {sub("An 8-character code will appear here. You only need your phone.")}
          </>
        ) : (
          <>
            {txt(d.phone + " · " + d.state, 16, brand, true)}
            {d.state === "pairing" && (
              <>
                {!!form.pairCode && <Text selectable style={{fontSize:28,letterSpacing:3,color:ink}}>{form.pairCode}</Text>}
                {sub("In the secondary WhatsApp account, open Linked devices, then Link a device and Link with phone number instead. Enter this private code there and return to check status. Never share it.")}
              </>
            )}
            {btn("Refresh status", () => personalAction(), false)}
            {d.linked && (
              <>
                {txt("One-time delivery test", 17, ink, true)}
                {d.testStatus ? (
                  <>
                    {sub("Test to " + d.testPhone + " · " + d.testStatus)}
                    {d.testStatus === "queued" && btn("Cancel test", () => task(async () => {
                      showPersonal(await api("personal/test", "DELETE"));
                    }), false)}
                    {d.testStatus === "accepted" && sub("Check the receiving phone to confirm delivery.")}
                  </>
                ) : d.state === "connected" ? (
                  <>
                    {field("testPhone", "Your receiving number", "03 or +country code")}
                    {sub("The next server check sends one WishMate test message. Birthday settings stay unchanged.")}
                    {btn("Queue one test message", () => task(async () => {
                      const phone = testNumber(form.testPhone, "your receiving number");
                      if (phone === d.phone) throw Error("Use a different receiving number.");
                      showPersonal(await api("personal/test", "POST", {phone}));
                    }), false)}
                  </>
                ) : sub("Refresh when WhatsApp has reconnected.")}
                {txt(d.automatic ? "Automatic birthdays enabled" : "Automatic sending off", 16, ink, true)}
                {sub("Select contacts below. Only future birthdays assigned to WhatsApp will send automatically. The server checks every five minutes. No PC required.")}
                {eligible.length ? multi("approved", eligible.map((p: Row) => p.id),
                  eligible.map((p: Row) => p.name + " " + p.phone)) :
                  sub("Assign a birthday with the WhatsApp channel to a contact first.")}
                {!!form.approved.length && btn("Enable for selected birthdays", () => personalAction("PATCH"))}
                {d.automatic && btn("Pause sending", () => task(async () => {
                  showPersonal(await api("personal", "PATCH", {approved: []}));
                }), false)}
              </>
            )}
            {btn("Disconnect and remove session", () => personalAction("DELETE"), false)}
            {sub("After disconnecting, also check Linked devices in WhatsApp and remove any remaining session.")}
          </>
        )}
      </View>
    );
  };
  const pcTest = () => (
    <View style={box}>
      {txt("Optional desktop test", 18, ink, true)}
      {sub("This separate test requires a running PC. Unofficial automation can restrict your WhatsApp account. Only use a secondary number and a consenting test recipient.")}
      {!demo && (data.whatsapp?.unavailable ? sub("Update the server to enable pairing.") : data.whatsapp?.sender ? (
        <>
          {txt(data.whatsapp.sender + " → " + data.whatsapp.recipient)}
          {sub(data.whatsapp.online ? "PC bridge online at last refresh" : "Waiting for PC bridge. Keep the PC awake.")}
          {form.bridgeCode && (
            <Text selectable style={{ color: ink, fontSize: 18 }}>
              {form.bridgeCode}
            </Text>
          )}
          {sub("Enter the private code on your own PC only. Disconnect to reset it. On WhatsApp, also log out under Linked devices.")}
          {btn("Refresh status", () => task(() => load()), false)}
          {btn("Disconnect automatic sending", () => task(async () => {
            await api("whatsapp", "DELETE");
            patch({ bridgeCode: "" });
            await load();
          }), false)}
        </>
      ) : (
        <>
          {sub("Both numbers are required. Use 03… for Pakistan or include the country code with +.")}
          {field("bridgeSender", "Secondary WhatsApp number", "Enter the number that sends wishes")}
          {field("bridgeRecipient", "Test recipient number", "Enter a different number to receive wishes")}
          {sub("While linked, new WhatsApp wishes for this number send automatically without review. All other numbers stay manual.")}
          {btn("Enable test and get PC code", () => task(async () => {
            const sender = testNumber(form.bridgeSender, "your secondary WhatsApp number");
            const recipient = testNumber(form.bridgeRecipient, "the test recipient number");
            if (sender === recipient) throw Error("Use a different number for the test recipient.");
            const result = await api("whatsapp", "POST", { sender, recipient });
            patch({bridgeCode: result.code});
            await load();
          }), false)}
        </>
      ))}
    </View>
  );
  const connections = () => (
    <View style={box}>
      {txt("Gmail", 18, ink, true)}
      {sub(
        account
          ? account.email
          : "Not connected · separate from Google sign-in",
      )}
      {demo ? (
        sub("Browser demo uses simulated email. Connect Gmail on Android only.")
      ) : !gmail.enabled ? (
        sub(
          "Gmail is disabled on this server. Enable Gmail API and configure the server first.",
        )
      ) : !account ? (
        <>
          {sub(
            "Choose any Gmail account. Allow sending only. Automatic delivery starts off.",
          )}
          {btn("Connect Gmail", () =>
            task(async () => {
              const code = await gmailCode();
              await api("gmail/connect", "POST", { code });
              await load();
              setNote("Gmail connected. Automatic sending is off.");
            }),
          )}
        </>
      ) : account.reconnect ? (
        sub("Permission expired. Disconnect and connect again.")
      ) : (
        <>
          {txt(
            account.automatic
              ? "Automatic email is on"
              : "Automatic email is off",
            15,
            brand,
            true,
          )}
          {btn(
            account.automatic
              ? "Turn off automatic sending"
              : "Enable automatic sending",
            () =>
              task(async () => {
                await api("gmail", "PATCH", { automatic: !account.automatic });
                await load();
              }),
          )}
          {btn(
            "Send test to my Gmail",
            () =>
              task(async () => {
                const result = await api("gmail/test", "POST");
                setNote(
                  "Test email to " + account.email + ": " + result.status,
                );
              }),
            false,
          )}
        </>
      )}
      {account &&
        !demo &&
        btn(
          "Disconnect Gmail",
          () =>
            task(async () => {
              const result = await api("gmail", "DELETE");
              await load();
              setNote(
                result.revoked
                  ? "Disconnected"
                  : "Disconnected locally. Remove the grant in your Google Account too.",
              );
            }),
          false,
        )}
      {txt("WhatsApp", 18, ink, true)}
      {!demo && btn("Connect personal WhatsApp", () => personalAction())}
      {!demo && sub("Link once to send selected birthday wishes automatically. Other wishes stay manual.")}
      {!demo && btn("Schedule in WhatsApp", showPlans, false)}
      {sub("Schedule up to 14 days ahead in personal WhatsApp. Use the queue for wishes already due.")}
      {!demo && btn("Open WhatsApp queue", showQueue, false)}
      {!demo && data.whatsapp?.sender && (
        <>
          {sub("Automatic test delivery is linked for one recipient. Disconnect to review all future wishes on this phone.")}
          {btn("Manage linked device", () => open("PC test"), false)}
        </>
      )}
      {btn("View delivery history", () => go("History"), false)}
      {txt("Phone contacts", 18, ink, true)}
      {sub(
        "Only contacts you select are linked. Sync leaves personal settings and existing birthdays alone.",
      )}
      {btn("Manage contact sync", () => open("Contact sync"), false)}
    </View>
  );
  const syncKey = "wishmate.sync." + me.id;
  const linked: Row[] = device
    ? people.filter((p: Row) => p.sourceKey?.startsWith(device + ":"))
    : [];
  const syncRows = async (
    entries: Entry[],
    records: Row[],
    newRelation?: string,
    allowReplacement = false,
  ) => {
    let saved = 0,
      failed = 0;
    const failures: string[] = [];
    for (const entry of entries) {
      const existing = records.find((p) => p.sourceKey === entry.sourceKey);
      if (!existing && !newRelation) continue;
      const { photo, ...input } = entry;
      try {
        await api("contacts/sync", "POST", {
          ...input,
          relationshipId: existing ? undefined : newRelation,
          allowReplacement,
        });
        saved++;
      } catch (error) {
        if (error instanceof Error && error.message.includes("Sign in again"))
          throw error;
        failed++;
        failures.push(entry.name);
      }
    }
    const last = new Date().toLocaleString();
    if (saved) {
      await setting(syncKey + ".last", last);
      setSyncInfo((old) => ({ ...old, last }));
      await load();
    }
    setNote(
      saved +
        " synced" +
        (failed
          ? " · Review duplicates or changed details: " +
            failures.slice(0, 4).join(", ")
          : ""),
    );
  };
  const scan = async (interactive: boolean) => {
    let id = await setting("wishmate.device");
    if (!id) {
      id = (await api("contacts/device")).device;
      await setting("wishmate.device", id!);
    }
    const entries = await readContacts(id!, interactive);
    setBook(entries);
    setDevice(id!);
    return entries;
  };
  const onAlert = useEffectEvent((tab: string) => {
    go(tab);
    void task(() => load());
  });
  useEffect(() => {
    if (!token || demo) return;
    return watchAlerts((tab) => onAlert(tab));
  }, [token]);
  useEffect(() => {
    if (!token || !me.id || demo) return;
    const check = () => {
      if (AppState.currentState === "active") void syncAlerts(me.id).catch(() => {});
    };
    const timer = setInterval(check, 60000);
    const sub = AppState.addEventListener("change", check);
    return () => { clearInterval(timer); sub.remove(); };
  }, [token, me.id]);
  const foreground = useEffectEvent(async () => {
    if (!token || busy) return;
    const enabled = (await setting(syncKey)) === "on";
    setSyncInfo({ enabled, last: (await setting(syncKey + ".last")) || "" });
    if (enabled)
      await task(async () => {
        const entries = await scan(false);
        const known = new Set(people.map((p: Row) => p.sourceKey));
        await syncRows(
          entries.filter((x) => known.has(x.sourceKey)),
          people,
        );
      });
  });
  useEffect(() => {
    if (!token) return;
    const run = () =>
      void foreground().catch(() => setNote("Check contact permissions."));
    const timer = setTimeout(run, 150);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") run();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [token]);
  const syncScreen = () => {
    const picked: string[] = form.picked || [];
    const matches = book.filter((c) =>
      (c.name + " " + (c.phone || "") + " " + (c.email || ""))
        .toLowerCase()
        .includes((form.query || "").toLowerCase()),
    );
    const duplicate = (c: Entry) =>
      people.some(
        (p: Row) =>
          p.sourceKey !== c.sourceKey &&
          ((c.phone && p.phone === c.phone) ||
            (c.email && p.email === c.email)),
      );
    const selectable = matches
      .filter((c) => (c.phone || c.email) && !duplicate(c))
      .map((c) => c.sourceKey);
    const missing = linked.filter(
      (p) => !book.some((c) => p.sourceKey === c.sourceKey),
    );
    const rel =
      form.relationshipId ||
      relationships.find((r: Row) => r.name === "Other")?.id ||
      relationships[0]?.id;
    return (
      <>
        <View style={box}>
          {sub(
            demo
              ? "Sample phone book only. No device data is read."
              : "Read contacts on this phone. Only selected names, email, phone and birthday are sent. Photos stay on the device.",
          )}
          {btn(
            device
              ? "Refresh phone list"
              : demo
                ? "Load sample contacts"
                : "Read phone contacts",
            () =>
              task(async () => {
                await scan(true);
                patch({ picked: [] });
              }),
          )}
          {sub("Last sync: " + (syncInfo.last || "Never"))}
          {btn(
            syncInfo.enabled ? "Turn off auto sync" : "Enable sync on app open",
            () =>
              task(async () => {
                if (!syncInfo.enabled && !device) await scan(true);
                await setting(syncKey, syncInfo.enabled ? "off" : "on");
                setSyncInfo({ ...syncInfo, enabled: !syncInfo.enabled });
              }),
            false,
          )}
          {sub(
            "Auto sync checks linked contacts on sign-in and when the app returns to the foreground. Missing contacts are kept until you review them.",
          )}
        </View>
        {!!device && (
          <View style={box}>
            {field("query", "Find contacts", "Name, email or phone")}
            {sub("Relationship for new contacts")}
            {chips(
              ids(relationships),
              rel,
              (v) => patch({ relationshipId: v }),
              names(relationships),
            )}
            <View style={spread}>
              {link("Select all results", () => patch({ picked: selectable }))}
              {link("Clear", () => patch({ picked: [] }))}
            </View>
            {matches.slice(0, form.limit || 40).map((c) => {
              const p = linked.find((p) => p.sourceKey === c.sourceKey);
              const on = picked.includes(c.sourceKey);
              const disabled = duplicate(c) || (!c.phone && !c.email);
              return (
                <View key={c.sourceKey} style={{ gap: 6 }}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    disabled={disabled}
                    style={row}
                    onPress={() =>
                      patch({
                        picked: on
                          ? picked.filter((v) => v !== c.sourceKey)
                          : [...picked, c.sourceKey],
                      })
                    }
                  >
                    {c.photo && (
                      <Image
                        source={{ uri: c.photo }}
                        style={{ width: 36, height: 36, borderRadius: 18 }}
                      />
                    )}
                    <View style={{ flex: 1 }}>
                      {txt(c.name, 15, ink, true)}
                      {sub(
                        [c.phone, c.email].filter(Boolean).join(" · ") ||
                          "No usable contact details",
                      )}
                      {duplicate(c)
                        ? sub("Duplicate · skipped")
                        : p
                          ? sub(
                              "Linked · " + p.name + " " + (p.phone || p.email),
                            )
                          : null}
                    </View>
                    {on ? <Check color={brand} /> : txt("â—‹", 22, muted)}
                  </Pressable>
                  {p &&
                    link("Unlink and keep person", () =>
                      save("contacts/link/" + p.id, "DELETE"),
                    )}
                </View>
              );
            })}
            {matches.length > (form.limit || 40) &&
              link("Show more", () =>
                patch({ limit: (form.limit || 40) + 40 }),
              )}
            {picked.length > 0 &&
              btn("Import or update (" + picked.length + ")", () =>
                task(async () => {
                  await syncRows(
                    book.filter((c) => picked.includes(c.sourceKey)),
                    people,
                    rel,
                    true,
                  );
                  setForm((previous) => ({ ...previous, picked: [] }));
                }),
              )}
            {linked.length > 0 &&
              btn(
                "Sync linked contacts",
                () =>
                  task(async () => {
                    const entries = await scan(true);
                    await syncRows(entries, linked);
                  }),
                false,
              )}
            {missing.map((p) => (
              <View key={p.id} style={{ gap: 5 }}>
                {txt(p.name + " · missing on phone")}
                {link("Keep and unlink", () =>
                  save("contacts/link/" + p.id, "DELETE"),
                )}
                {link("Review deletion", () => newPerson(p))}
              </View>
            ))}
          </View>
        )}
      </>
    );
  };

  const settings = () => (
    <View style={box}>
      {sub("Appearance · saves automatically")}
      {chips(["system", "light", "dark"], form.theme, (next) =>
        task(async () => {
          patch({ theme: next });
          try {
            const updated = await api("me", "PATCH", { theme: next });
            setData((previous) => ({ ...previous, me: updated }));
          } catch (error) {
            setForm((previous) => ({ ...previous, theme: me.theme }));
            throw error;
          }
        }),
      )}
      {field("senderName", "Sender name")}
      {choose("language", "Default language", langs, languages)}
      {zonePicker("Default time zone")}
      {btn("Save settings", () =>
        task(async () => {
          await api("me", "PATCH", {
            theme: form.theme,
            language: form.language,
            zone: form.zone,
          });
          await api("sender", "PUT", { senderName: form.senderName || null });
          await load();
          setForm({});
          setNote("Preferences saved");
        }),
      )}
      {txt("Notifications", 17, ink, true)}
      {demo ? sub("Phone notifications are available on Android.") : (
        <>
          {txt(form.alertOn ? "Notifications on" : "Notifications off", 15, brand, true)}
          {sub("Get reminders and alerts for failed, unconfirmed or missing wishes. Names may appear on this phone. Background checks can be delayed by Android.")}
          {sub("Remind me")}
          {multi("days", ["0", "10", "1440", "10080"], ["At due time", "10 min before", "1 day before", "7 days before"])}
          {toggle("successAlerts", "Also notify when WhatsApp accepts a wish")}
          {btn(form.alertOn ? "Save alerts and check now" : "Enable notifications", updateAlerts)}
          {!!form.lastAlert && sub("Last checked: " + new Date(form.lastAlert).toLocaleString())}
          {form.alertOn && btn("Test notification", () => task(async () => {
            await testAlert();
            setNote("Test notification posted. Check your notification shade.");
          }), false)}
          {form.alertOn && btn("Turn off notifications", () => task(async () => {
            await stopAlerts();
            patch({alertOn:false,lastAlert:null});
            setNote("Notifications turned off on this phone.");
          }), false)}
          {link("Android app settings", () => void Linking.openSettings())}
        </>
      )}
      {txt("Delivery channels", 17, ink, true)}
      {btn("Gmail & WhatsApp", () => open("Connections"), false)}
      {btn("Contact sync", () => open("Contact sync"), false)}
      {sub(
        gmail.enabled
          ? account?.email || "Gmail not connected"
          : "Gmail unavailable",
      )}
      {!demo && link("Optional desktop test", () => open("PC test"))}
      {btn(
        "Sign out",
        () =>
          task(async () => {
            try {
              await stopAlerts();
              await api("auth/logout", "POST");
            } finally {
              reset();
              go("Home");
            }
          }),
        false,
      )}
    </View>
  );
  const forms: Record<string, () => React.ReactNode> = {
    "Schedule in WhatsApp": plansScreen,
    "WhatsApp queue": outbox,
    Connections: connections,
    "PC test": pcTest,
    "Personal WhatsApp": personalScreen,
    "Contact sync": syncScreen,
    Person: personForm,
    Assign: assignmentForm,
    Event: eventForm,
    Template: templateForm,
    Settings: settings,
    Relationships: () => (
      <View style={box}>
        {relationships.map((r: Row) => (
          <Pressable key={r.id} onPress={() => open("Relationships", r)}>
            {txt(r.name + " · " + r.address, 15, brand, true)}
          </Pressable>
        ))}
        {field("name", "Relationship name")}
        {choose("address", "Default address", ["auto", ...addresses])}
        {btn(form.id ? "Save changes" : "Add relationship", () =>
          save(
            form.id ? "relationships/" + form.id : "relationships",
            form.id ? "PATCH" : "POST",
            { name: form.name, address: form.address || "auto" },
          ),
        )}
        {form.id && link("New relationship", () => open("Relationships"))}
      </View>
    ),
    Preview: () => (
      <View style={box}>
        {field("date", "Occasion date")}
        {btn("Generate preview", () =>
          task(async () => {
            const preview = await api("preview", "POST", {
              assignmentId: form.assignmentId,
              date: form.date,
            });
            setForm({ ...form, preview });
          }),
        )}
        {form.preview && txt(form.preview.body, 19, brand, true)}
      </View>
    ),
  };
  const pages: Record<string, React.ReactNode> = {
    Home: home,
    People: peopleList,
    Events: eventList,
    Messages: library,
    History: logs,
  };
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: dark ? "#0D0C13" : "#EDEBF4" }}
    >
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      <KeyboardAvoidingView
        style={{
          flex: 1,
          width: "100%",
          maxWidth: 510,
          alignSelf: "center",
          backgroundColor: bg,
        }}
        behavior="padding"
      >
        <View
          style={{
            paddingHorizontal: 20,
            paddingVertical: 14,
            backgroundColor: card,
          }}
        >
          {form.screen ? (
            <View style={row}>
              <Pressable
                accessibilityLabel="Back"
                onPress={() => open("")}
                hitSlop={9}
              >
                <ChevronLeft color={brand} />
              </Pressable>
              {txt(form.screen, 19, ink, true)}
            </View>
          ) : (
            greeting
          )}
        </View>
        {busy && <ActivityIndicator color={brand} />}
        {!!note && (
          <Pressable
            onPress={() => setNote("")}
            style={{ padding: 12, backgroundColor: soft }}
          >
            {txt(note + "   ×", 14, brand, true)}
          </Pressable>
        )}
        <ScrollView
          key={form.screen || page}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: 40 }}
        >
          {!token ? (
            <>
              {hero(true)}
              <View style={box}>
                {title(demo ? "Explore WishMate" : "Welcome back")}
                {sub(
                  demo
                    ? "Try the app with fictional contacts. Changes stay in a separate test database. Please use sample details only."
                    : "Sign in to see your people and upcoming occasions.",
                )}
                {btn(demo ? "Open demo" : "Continue with Google", login)}
              </View>
            </>
          ) : form.screen ? (
            forms[form.screen]?.()
          ) : (
            pages[page]
          )}
        </ScrollView>
        {!!token && !form.screen && (
          <View
            style={{
              ...spread,
              gap: 0,
              paddingVertical: 10,
              backgroundColor: card,
              borderTopWidth: 1,
              borderColor: edge,
            }}
          >
            {tabs.map((v, i) => {
              const Icon = icons[i],
                c = v === page ? brand : muted;
              return (
                <Pressable
                  key={v}
                  accessibilityRole="button"
                  onPress={() => go(v)}
                  style={{ flex: 1, alignItems: "center", gap: 4 }}
                >
                  <Icon size={21} color={c} />
                  {txt(v, 11, c, v === page)}
                </Pressable>
              );
            })}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
