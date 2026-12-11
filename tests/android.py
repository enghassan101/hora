"""Install the universal APK on a booted emulator and walk through the main screens."""
import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "com.hassanahmad.hora"


def adb(*args):
    return subprocess.run(["adb", *args], capture_output=True, text=True, timeout=60, check=True).stdout


def find(label, timeout=90):
    deadline = time.monotonic() + timeout
    seen = []
    while time.monotonic() < deadline:
        try:
            adb("shell", "uiautomator", "dump", "/data/local/tmp/hora.xml")
            seen = []
            for node in ET.fromstring(adb("shell", "cat", "/data/local/tmp/hora.xml")).iter("node"):
                value = node.get("text") or node.get("content-desc") or ""
                seen.append(value)
                if label.lower() in value.lower():
                    return [int(n) for n in re.findall(r"\d+", node.get("bounds"))]
        except (ET.ParseError, subprocess.SubprocessError):
            pass
        time.sleep(1)
    raise AssertionError(f"{label!r} not on screen. Saw: {[s for s in seen if s][:40]}")


def tap(label):
    left, top, right, bottom = find(label)
    adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))


adb("install", "--no-incremental", "-r", os.getenv("HORA_APK", "build/android/hora-universal.apk"))
adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
adb("shell", "wm", "dismiss-keyguard")
adb("shell", "am", "start", "-W", "-n", PACKAGE + "/.MainActivity")
find("World Time")
tap("Clock")
find("Swipe sideways")
tap("Search")
find("Add a city")
adb("shell", "input", "keyevent", "KEYCODE_BACK")
find("World Time")
subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=open("build/android/emulator.png", "wb"), check=True)
print("APK launched offline, switched screens and handled the back button.")
