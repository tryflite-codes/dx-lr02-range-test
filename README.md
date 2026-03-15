# LoRa Range Test System

A complete system for testing DX02 LoRa antenna range using two ESP32 devices and a React Native mobile app.

## Overview

This project consists of:
- **ESP32 Base Station**: Sends periodic packets and measures round-trip latency
- **ESP32 Mobile Unit**: Receives packets, sends responses, and broadcasts statistics via BLE
- **React Native Mobile App**: Connects to mobile ESP32 via BLE, displays live statistics, tracks GPS location, and calculates distance from start point

## Hardware Requirements

### ESP32 Devices (2x)
- ESP32 development board (e.g., ESP32 DevKit)
- LoRa module (SX1276/SX1278) with DX02 antenna
- Antenna connections for both devices

### Mobile Device
- iPhone or Android phone
- Bluetooth Low Energy (BLE) support
- GPS capability

## Wiring Diagram

### ESP32 to LoRa Module Connections (Serial/UART)

```
ESP32          LoRa Module
------         -----------
GPIO16 (RX)    -> TX (LoRa module TX)
GPIO17 (TX)    -> RX (LoRa module RX)
3.3V           -> VCC
GND            -> GND
```

**Note**: 
- Pin assignments can be adjusted in the firmware code (LORA_RX and LORA_TX defines)
- Default baud rate is 9600 (adjust LORA_BAUD if your module uses a different rate)
- Ensure proper voltage levels (3.3V) - use level shifter if module is 5V

## Software Setup

### ESP32 Firmware

1. **Install Arduino IDE** (or PlatformIO)
2. **Install ESP32 Board Support**:
   - In Arduino IDE: File → Preferences → Additional Board Manager URLs
   - Add: `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
   - Tools → Board → Boards Manager → Search "ESP32" → Install

3. **Install Required Libraries**:
   - ESP32 BLE Arduino library (included with ESP32 board support)
   - No additional LoRa library needed - uses Serial/UART communication

4. **Upload Firmware**:
   - Open `esp32_base_station/esp32_base_station.ino` in Arduino IDE
   - Select your ESP32 board and port
   - Upload to the base station ESP32
   - Repeat for `esp32_mobile/esp32_mobile.ino` on the mobile ESP32

5. **Configure Serial Settings** (if needed):
   - Adjust `LORA_BAUD` baud rate (default: 9600)
   - Modify `LORA_RX` and `LORA_TX` pin assignments if using different GPIO pins
   - Ensure both devices use the same baud rate

### React Native Mobile App

1. **Prerequisites**:
   - Node.js (v14 or higher)
   - npm or yarn
   - Expo CLI: `npm install -g expo-cli`
   - For iOS: Xcode (Mac only) or Expo Go app
   - For Android: Android Studio or Expo Go app

2. **Install Dependencies**:
   ```bash
   cd react-native-app
   npm install
   ```

3. **Run the App**:
   ```bash
   npm start
   ```
   - Scan QR code with Expo Go app (iOS/Android)
   - Or press `i` for iOS simulator / `a` for Android emulator

4. **Build Standalone App** (optional):
   ```bash
   expo build:ios    # For iOS
   expo build:android # For Android
   ```

## Usage

### Initial Setup

1. **Power up both ESP32 devices**:
   - Base station: Plug into power source (USB or external power)
   - Mobile unit: Connect to portable power bank

2. **Open Serial Monitor** (optional):
   - Base station: Monitor at 115200 baud to see packet transmission
   - Mobile unit: Monitor at 115200 baud to see received packets

3. **Launch Mobile App**:
   - Open the React Native app on your phone
   - Grant Bluetooth and Location permissions when prompted

### Running a Range Test

1. **Connect to Mobile ESP32**:
   - Tap "Scan for ESP32" in the app
   - Select "LoRa Range Test" device from the list
   - Wait for connection confirmation

2. **Record Start Location**:
   - Ensure GPS has acquired location (wait a few seconds)
   - Tap "Record Start Location"
   - This sets your starting point for distance calculations

3. **Begin Testing**:
   - Start walking/moving away from the base station
   - The app will display:
     - Live statistics (packets received, latency, RSSI, SNR)
     - Current GPS location
     - Distance from start location
     - Packet loss percentage

4. **Monitor Performance**:
   - Watch the statistics update in real-time
   - Note when packet loss increases significantly
   - Check RSSI values (lower = weaker signal)
   - Monitor latency (should remain relatively stable)

5. **End Test**:
   - Tap "Disconnect" when finished
   - Review statistics to determine maximum range

## Understanding the Statistics

- **Packets Received**: Number of ping packets successfully received by mobile unit
- **Packets Sent**: Number of pong responses sent back
- **Packets Lost**: Estimated packets lost based on sequence numbers
- **Avg Latency**: Average round-trip time in milliseconds
- **RSSI**: Received Signal Strength Indicator (dBm, typically -30 to -120)
- **SNR**: Signal-to-Noise Ratio (dB, higher is better)

## Troubleshooting

### ESP32 Issues

**Serial communication issues**:
- Check wiring connections (RX to TX, TX to RX)
- Verify power supply (3.3V)
- Ensure baud rate matches on both devices (default: 9600)
- Check Serial Monitor for error messages
- Try different GPIO pins if needed
- Verify voltage levels match (use level shifter if module is 5V)

**No packets received**:
- Verify both devices use the same baud rate
- Check Serial wiring (RX/TX are swapped between devices)
- Ensure LoRa module is properly configured for your region/frequency
- Check antenna connections
- Monitor Serial output on both devices for debugging

**Serial output shows errors**:
- Verify baud rate is 115200
- Check USB cable connection
- Try different USB port

### Mobile App Issues

**Bluetooth not connecting**:
- Ensure ESP32 mobile unit is powered on
- Check Bluetooth is enabled on phone
- Restart the app
- Try scanning again

**No location data**:
- Grant location permissions in phone settings
- Ensure GPS is enabled
- Move to an area with clear sky view
- Wait a few seconds for GPS lock

**Statistics not updating**:
- Verify BLE connection is active
- Check ESP32 serial output for errors
- Ensure LoRa communication is working (check base station serial)

## Customization

### Adjusting Packet Interval

In `esp32_base_station.ino`, modify:
```cpp
const unsigned long PACKET_INTERVAL_MS = 1000; // Change to desired interval
```

### Changing Serial Baud Rate

Update `LORA_BAUD` in both firmware files:
```cpp
#define LORA_BAUD  9600 // Change to match your LoRa module's baud rate
```

Common baud rates: 9600, 19200, 38400, 57600, 115200

### Changing Serial Pins

Update pin assignments in both firmware files:
```cpp
#define LORA_RX    16   // Change to your desired RX pin
#define LORA_TX    17   // Change to your desired TX pin
```

### Modifying BLE Service UUIDs

If you need to change BLE UUIDs, update them in:
1. `esp32_mobile/esp32_mobile.ino`
2. `react-native-app/App.js`

Ensure they match exactly.

## License

This project is provided as-is for range testing purposes.

## Notes

- Maximum range depends on antenna, power, terrain, and interference
- DX02 antenna is directional - orient it properly for best results
- Test in open areas for maximum range
- Urban environments will have shorter range due to obstacles
- Weather conditions can affect LoRa propagation
