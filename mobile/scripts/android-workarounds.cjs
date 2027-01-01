const fs = require("node:fs");
const path = require("node:path");
if (process.platform !== "win32") process.exit(0);
function patch(relative, marker, anchor, replacement) {
  const file = path.resolve(__dirname, "../node_modules", relative);
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  if (text.includes(marker)) return;
  if (!text.includes(anchor)) throw Error("Review Android build settings for " + relative);
  fs.writeFileSync(file, text.replace(anchor, replacement));
}
for (const lib of ["react-native-worklets", "react-native-reanimated"]) {
  patch(lib + "/android/CMakeLists.txt", "CMAKE_OBJECT_PATH_MAX",
    "set(CMAKE_EXPORT_COMPILE_COMMANDS ON)", "set(CMAKE_OBJECT_PATH_MAX 180)\nset(CMAKE_EXPORT_COMPILE_COMMANDS ON)");
}
const dir = path.resolve(__dirname, "../../.cache/r").replaceAll("\\", "/");
patch("react-native-reanimated/android/build.gradle.kts", "buildStagingDirectory",
  'path = file("CMakeLists.txt")', 'buildStagingDirectory = file("' + dir + '")\n            path = file("CMakeLists.txt")');
patch("expo-modules-core/android/cmake/worklets.cmake", "WORKLETS_STABLE_API_TARGET",
  "use_expo_common(expo-modules-worklets)", 'use_expo_common(expo-modules-worklets)\ntarget_compile_definitions(expo-modules-worklets PRIVATE "WORKLETS_STABLE_API_TARGET=\\"0.14.0\\"")');
