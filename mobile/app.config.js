const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

// USB testing uses adb reverse. Never permit cleartext traffic beyond loopback.
module.exports = ({ config }) => {
  const usb = process.env.WISHMATE_USB === "1";
  const app = {
    ...config,
    android: {
      ...config.android,
      blockedPermissions: ["android.permission.WRITE_CONTACTS"],
    },
  };
  if (!usb) return app;
  const result = withAndroidManifest(app, (mod) => {
    mod.modResults.manifest.application[0].$["android:networkSecurityConfig"] =
      "@xml/wishmate_usb";
    return mod;
  });
  return withDangerousMod(result, ["android", async (mod) => {
    const folder = path.join(mod.modRequest.platformProjectRoot, "app/src/main/res/xml");
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, "wishmate_usb.xml"),
      '<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain>127.0.0.1</domain></domain-config></network-security-config>');
    return mod;
  }]);
};
