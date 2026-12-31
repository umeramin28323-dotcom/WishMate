import React, { useState } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  Modal,
  FlatList,
  KeyboardAvoidingView,
} from "react-native";
import { ChevronDown, Check, X } from "lucide-react-native";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";
import zones from "./zones.json";

const names =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;
const countries = getCountries()
  .map((code) => ({
    value: code,
    label: (names?.of(code) ?? code) + "  +" + getCountryCallingCode(code),
  }))
  .sort((a, b) => a.label.localeCompare(b.label));
const timeZones = zones.map((value) => ({ value, label: value }));

export function splitPhone(raw?: string | null) {
  const digits = raw?.trim().replace(/^00/, "+") || "";
  const parsed = digits.startsWith("+")
    ? parsePhoneNumberFromString(digits)
    : undefined;
  if (parsed?.country)
    return { country: parsed.country, phone: parsed.nationalNumber };
  return { country: "PK", phone: digits };
}
export function normalizedPhone(value: string, country: CountryCode) {
  if (!value?.trim()) return null;
  const parsed = parsePhoneNumberFromString(value.trim().replace(/^00/, "+"), {
    defaultCountry: country,
    extract: false,
  });
  if (!parsed?.isPossible() || parsed.ext)
    throw Error("Check the WhatsApp number and country code.");
  return parsed.number;
}

type Props = {
  title: string;
  value: string;
  change: (value: string) => void;
  palette: {
    card: string;
    bg: string;
    ink: string;
    brand: string;
    muted: string;
    edge: string;
  };
  country?: boolean;
};
export function Picker({ title, value, change, palette, country }: Props) {
  const [visible, show] = useState(false);
  const [query, search] = useState("");
  const { card, bg, ink, brand, muted, edge } = palette;
  const items = country ? countries : timeZones;
  const normalize = (s: string) => s.toLowerCase().replace(/[ _]/g, "");
  const filtered = items.filter((o) =>
    normalize(o.label + " " + o.value).includes(normalize(query)),
  );
  const current = country
    ? "+" + getCountryCallingCode(value as CountryCode)
    : value;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        onPress={() => {
          search("");
          show(true);
        }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          backgroundColor: bg,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: edge,
          padding: 12,
          minHeight: 46,
        }}
      >
        <Text style={{ fontSize: 16, color: ink, flexShrink: 1 }}>
          {current}
        </Text>
        <ChevronDown size={17} color={brand} />
      </Pressable>
      <Modal
        transparent
        animationType="fade"
        visible={visible}
        onRequestClose={() => show(false)}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={{
            flex: 1,
            backgroundColor: "#100B2580",
            alignItems: "center",
            justifyContent: "center",
            padding: 18,
          }}
        >
          <View
            style={{
              borderRadius: 22,
              backgroundColor: card,
              width: "100%",
              maxWidth: 460,
              height: "75%",
              padding: 18,
              gap: 12,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Text style={{ fontSize: 19, fontWeight: "700", color: ink }}>
                {title}
              </Text>
              <Pressable
                accessibilityLabel="Close list"
                hitSlop={10}
                onPress={() => show(false)}
              >
                <X size={22} color={muted} />
              </Pressable>
            </View>
            <TextInput
              accessibilityLabel="Search list"
              autoCapitalize="none"
              placeholder={
                country ? "Search country or code" : "Search city or time zone"
              }
              placeholderTextColor={muted}
              value={query}
              onChangeText={search}
              style={{
                backgroundColor: bg,
                color: ink,
                padding: 13,
                fontSize: 16,
                borderRadius: 12,
              }}
            />
            <FlatList
              data={filtered}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(item) => item.value}
              ListEmptyComponent={
                <Text style={{ color: muted }}>No matches</Text>
              }
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    change(item.value);
                    show(false);
                  }}
                  style={{
                    paddingVertical: 14,
                    flexDirection: "row",
                    justifyContent: "space-between",
                    borderBottomColor: edge,
                    borderBottomWidth: 1,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      color: item.value === value ? brand : ink,
                    }}
                  >
                    {item.label}
                  </Text>
                  {item.value === value && <Check color={brand} size={19} />}
                </Pressable>
              )}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
