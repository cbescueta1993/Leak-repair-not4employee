# DCWD Leak Repair App

**Mobile application for Davao City Water District leak repair investigations and reporting.**

---

##  Overview

Field technician app for managing leak repair dispatches, conducting investigations, and submitting detailed repair reports with photo documentation.

---

##  Key Features

-  **JWT Authentication** - Secure login with employee ID
-  **Free Maps** - Leaflet/OpenStreetMap integration (no API key)
-  **MO List** - View assigned dispatch work orders
-  **Investigation Report** - 280+ field comprehensive form
-  **Real Camera** - Capture 6 photos per report (2 max for repair steps)
-  **Full API Integration** - Live backend connectivity
-  **Secure Storage** - Encrypted token management

---

##  Quick Start

### Prerequisites
- Node.js 18+
- Android SDK (for builds)
- Physical Android device (for camera testing)

### Installation
```bash
npm install
```

### Development
```bash
npx expo start
```

### Build APK
```bash
cd android
./gradlew assembleRelease
```

### Install to Device
```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

---

## 🔧 Tech Stack

- **React Native** 0.81.4
- **Expo SDK** (Camera, Image Picker, Secure Store)
- **Leaflet** (Maps)
- **JWT Authentication**
- **FormData/Multipart** (File uploads)

---

##  Documentation

See the `docs/` folder for detailed documentation:

- `CURRENT_FEATURES.md` - Complete feature list
- `API_INTEGRATION_GUIDE.md` - API endpoints & usage
- `CAMERA_IMPLEMENTATION.md` - Photo capture details
- `JWT_AUTHENTICATION_README.md` - Auth flow
- `MAP_IMPLEMENTATION.md` - Leaflet integration

---

##  Key Dependencies

```json
{
  "expo-camera": "17.0.8",
  "expo-image-picker": "17.0.8",
  "expo-media-library": "18.2.0",
  "expo-secure-store": "15.0.7",
  "react-native-webview": "latest"
}
```

---

##  Build Configuration

- **Min SDK:** 24
- **Target SDK:** 36
- **Gradle:** 8.14.3
- **Build Tools:** 36.0.0

---

##  License

Proprietary - Davao City Water District

---

##  Repository

**Branch:** `new`  
**GitHub:** https://github.com/xaviworks/Leak-repair-not4employee

---

**Last Updated:** October 31, 2025
