# Quick Start Guide

## 1. ESP32 Setup (5 minutes)

### Base Station
1. Open `esp32_base_station/esp32_base_station.ino` in Arduino IDE
2. Install ESP32 board support (if not already installed)
3. Install "LoRa" library by Sandeep Mistry
4. Connect ESP32 + LoRa module (see wiring in README.md)
5. Select board: Tools → Board → ESP32 Dev Module
6. Select port: Tools → Port → (your COM port)
7. Click Upload

### Mobile Unit
1. Open `esp32_mobile/esp32_mobile.ino` in Arduino IDE
2. Same library requirements as base station
3. Connect second ESP32 + LoRa module
4. Upload to second ESP32
5. Keep this ESP32 powered (use power bank)

## 2. Mobile App Setup (10 minutes)

### Option A: Using Expo Go (Easiest)
```bash
cd react-native-app
npm install
npm start
```
- Install Expo Go app on your phone
- Scan QR code with Expo Go
- App will load automatically

### Option B: Development Build
```bash
cd react-native-app
npm install
npx expo run:ios    # For iOS (requires Mac)
npx expo run:android # For Android
```

## 3. Running a Test (2 minutes)

1. **Power up both ESP32s**
   - Base station: Plug into USB/power
   - Mobile unit: Connect to power bank

2. **Open mobile app**
   - Grant Bluetooth permission
   - Grant Location permission

3. **Connect**
   - Tap "Scan for ESP32"
   - Select "LoRa Range Test"
   - Wait for "Connected" status

4. **Start testing**
   - Tap "Record Start Location"
   - Walk away from base station
   - Watch statistics update in real-time
   - Distance updates automatically

## Troubleshooting

**Can't find ESP32 in scan?**
- Ensure mobile ESP32 is powered on
- Check Bluetooth is enabled on phone
- Try restarting the app

**No statistics updating?**
- Check ESP32 serial monitor (115200 baud)
- Verify LoRa packets are being received
- Ensure base station is powered and sending packets

**GPS not working?**
- Grant location permissions
- Move to area with clear sky view
- Wait 10-30 seconds for GPS lock

## Expected Behavior

- Base station sends packet every 1 second
- Mobile unit receives and responds
- App shows live stats every second
- Distance updates as you move
- RSSI decreases as you move away
- Packet loss increases at longer ranges
