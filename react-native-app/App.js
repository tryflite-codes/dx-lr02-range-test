import React, { useState, useEffect, useRef } from "react";
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  LayoutAnimation,
  Platform,
  UIManager,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
// Use legacy FileSystem API so existing writeAsStringAsync calls continue to work on this SDK
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import AsyncStorage from "@react-native-async-storage/async-storage";

// WebSocket server address (ESP32 Access Point)
// Default ESP32 AP IP is usually 192.168.4.1
const WS_SERVER_URL = "ws://192.168.4.1:81";

const App = () => {
  const [ws, setWs] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [serverIp, setServerIp] = useState("192.168.4.1");
  const [showConnInstructions, setShowConnInstructions] = useState(true);

  // Enable LayoutAnimation on Android for smooth collapse/expand
  useEffect(() => {
    if (
      Platform.OS === "android" &&
      UIManager.setLayoutAnimationEnabledExperimental
    ) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  // Statistics
  const [packetsReceived, setPacketsReceived] = useState(0);
  const [packetsSent, setPacketsSent] = useState(0);
  const [packetsLost, setPacketsLost] = useState(0);
  const [avgLatency, setAvgLatency] = useState(0.0);
  const [recentLatency, setRecentLatency] = useState(0.0);
  const [rssi, setRssi] = useState(0);
  const [snr, setSnr] = useState(0.0);

  // Per-packet logs for CSV export
  const [packetLogs, setPacketLogs] = useState([]);
  const currentLocationRef = useRef(null);
  const distanceRef = useRef(0.0);

  // Location
  const [startLocation, setStartLocation] = useState(null);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [distance, setDistance] = useState(0.0);
  const [locationPermission, setLocationPermission] = useState(false);

  useEffect(() => {
    // Request location permission and start location updates
    let locationSubscription = null;

    const startLocationUpdates = async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        console.log("Location permission denied");
        return;
      }

      setLocationPermission(true);

      // Start watching location
      locationSubscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          distanceInterval: 1, // Update every meter
          timeInterval: 1000,
        },
        (position) => {
          const loc = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          };
          setCurrentLocation(loc);

          // Calculate distance if start location is set
          if (startLocation) {
            const dist = calculateDistance(
              startLocation.latitude,
              startLocation.longitude,
              loc.latitude,
              loc.longitude,
            );
            setDistance(dist);
          }
        },
      );
    };

    startLocationUpdates();

    return () => {
      if (locationSubscription) {
        locationSubscription.remove();
      }
      // Close WebSocket connection
      if (ws) {
        ws.close();
      }
    };
  }, [startLocation]);

  // keep refs up-to-date for websocket message handler to read latest location/distance
  useEffect(() => {
    currentLocationRef.current = currentLocation;
  }, [currentLocation]);

  useEffect(() => {
    distanceRef.current = distance;
  }, [distance]);

  // Location permission is now handled in useEffect with expo-location

  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371000; // Earth's radius in meters
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const connectToDevice = () => {
    if (isConnecting || isConnected) {
      return;
    }

    setIsConnecting(true);
    const wsUrl = `ws://${serverIp}:81`;
    console.log("Connecting to WebSocket:", wsUrl);

    try {
      const websocket = new WebSocket(wsUrl);

      websocket.onopen = () => {
        console.log("WebSocket connected");
        setIsConnected(true);
        setIsConnecting(false);
        setWs(websocket);
      };

      websocket.onmessage = (event) => {
        try {
          const stats = JSON.parse(event.data);
          parseStats(stats);

          // append per-packet log (includes latest location/distance from refs)
          const timestamp = new Date().toISOString();
          setPacketLogs((prev) => [
            ...prev,
            {
              timestamp,
              packets_received: stats.packets_received ?? "",
              packets_sent: stats.packets_sent ?? "",
              packets_lost: stats.packets_lost ?? "",
              avg_latency_ms: stats.avg_latency_ms ?? "",
              rssi: stats.rssi ?? "",
              snr: stats.snr ?? "",
              latitude: currentLocationRef.current?.latitude ?? "",
              longitude: currentLocationRef.current?.longitude ?? "",
              distance_m: distanceRef.current ?? "",
            },
          ]);
        } catch (error) {
          console.error("Parse stats error:", error);
          console.log("Raw message:", event.data);
        }
      };

      websocket.onerror = (error) => {
        console.error("WebSocket error:", error);
        setIsConnecting(false);
        Alert.alert(
          "Connection Error",
          'Failed to connect to ESP32. Make sure you are connected to the "LoRaRangeTest" WiFi network.',
        );
      };

      websocket.onclose = () => {
        console.log("WebSocket disconnected");
        setIsConnected(false);
        setIsConnecting(false);
        setWs(null);
      };
    } catch (error) {
      console.error("Connection error:", error);
      Alert.alert("Connection Error", error.message || "Failed to connect");
      setIsConnecting(false);
    }
  };

  const disconnect = () => {
    if (ws) {
      ws.close();
      setWs(null);
      setIsConnected(false);
    }
  };

  const parseStats = (stats) => {
    setPacketsReceived(stats.packets_received || 0);
    setPacketsSent(stats.packets_sent || 0);
    setPacketsLost(stats.packets_lost || 0);
    setAvgLatency(stats.avg_latency_ms || 0.0);
    setRecentLatency(stats.recent_latency_ms || 0.0);
    setRssi(stats.rssi || 0);
    setSnr(stats.snr || 0.0);
  };

  // --- CSV / export helpers ---
  const escapeCsv = (val) => {
    if (val === null || val === undefined) return "";
    const s = String(val);
    if (s.includes('"') || s.includes(",") || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const logsToCsv = (logs) => {
    const headers = [
      "timestamp",
      "packets_received",
      "packets_sent",
      "packets_lost",
      "avg_latency_ms",
      "rssi",
      "snr",
      "latitude",
      "longitude",
      "distance_m",
    ];
    const rows = logs.map((log) =>
      headers.map((h) => escapeCsv(log[h])).join(","),
    );
    return [headers.join(","), ...rows].join("\n");
  };

  const exportCsvFile = async () => {
    if (!packetLogs.length) {
      Alert.alert("No data", "No packet logs to export.");
      return null;
    }

    try {
      const csv = logsToCsv(packetLogs);
      const filename = `lora_packets_${Date.now()}.csv`;

      // Web fallback: expo-file-system writeAsStringAsync is not available on web runtime.
      if (
        Platform.OS === "web" ||
        typeof FileSystem.writeAsStringAsync !== "function" ||
        !FileSystem.documentDirectory
      ) {
        try {
          const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          Alert.alert(
            "Saved",
            "CSV downloaded to your browser's downloads folder.",
          );
          return url;
        } catch (err) {
          console.error("Export CSV (web) error", err);
          Alert.alert("Error", "Failed to download CSV file.");
          return null;
        }
      }

      const fileUri = FileSystem.documentDirectory + filename;
      await FileSystem.writeAsStringAsync(fileUri, csv, {
        encoding:
          (FileSystem.EncodingType && FileSystem.EncodingType.UTF8) || "utf8",
      });
      Alert.alert("Saved", `CSV saved to:\n${fileUri}`);
      return fileUri;
    } catch (err) {
      console.error("Export CSV error", err);
      Alert.alert("Error", "Failed to save CSV file.");
      return null;
    }
  };

  const shareCsv = async () => {
    // Web: try Web Share API (files) first, otherwise download as fallback
    if (Platform.OS === "web") {
      if (!packetLogs.length) {
        Alert.alert("No data", "No packet logs to export.");
        return;
      }
      const csv = logsToCsv(packetLogs);
      const filename = `lora_packets_${Date.now()}.csv`;
      try {
        const file = new File([csv], filename, { type: "text/csv" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: "LoRa packets CSV" });
          return;
        }
      } catch (err) {
        console.warn("Web Share API error / unsupported:", err);
      }
      // fallback to download
      await exportCsvFile();
      Alert.alert(
        "Sharing not available",
        "File downloaded — use your browser to share it.",
      );
      return;
    }

    // Native platforms: use expo-sharing
    const fileUri = await exportCsvFile();
    if (!fileUri) return;
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      Alert.alert(
        "Sharing not available",
        "Sharing is not available on this platform.",
      );
      return;
    }
    try {
      await Sharing.shareAsync(fileUri, {
        dialogTitle: "Share LoRa packets CSV",
      });
    } catch (err) {
      console.error("Share error", err);
      Alert.alert("Error", "Failed to share file.");
    }
  };

  const recordStartLocation = () => {
    if (currentLocation) {
      setStartLocation({
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      });
      AsyncStorage.setItem(
        "startLocation",
        JSON.stringify({
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
        }),
      );
    } else {
      Alert.alert(
        "No Location",
        "Unable to get current location. Please ensure location services are enabled.",
      );
    }
  };

  const loadStartLocation = async () => {
    try {
      const saved = await AsyncStorage.getItem("startLocation");
      if (saved) {
        setStartLocation(JSON.parse(saved));
      }
    } catch (error) {
      console.error("Load start location error:", error);
    }
  };

  useEffect(() => {
    loadStartLocation();
  }, []);

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.title}>LoRa Range Test</Text>

        {/* Connection Status */}
        <View style={styles.statusContainer}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isConnected ? "#4CAF50" : "#F44336" },
            ]}
          />
          <Text style={styles.statusText}>
            {isConnected ? "Connected" : "Disconnected"}
          </Text>
        </View>

        {/* Connection Info */}
        {!isConnected && (
          <View style={styles.infoBox}>
            <TouchableOpacity
              style={styles.instructionHeader}
              onPress={() => {
                LayoutAnimation.configureNext(
                  LayoutAnimation.Presets.easeInEaseOut,
                );
                setShowConnInstructions((prev) => !prev);
              }}
            >
              <Text style={styles.sectionTitle}>Connection Instructions</Text>
              <Text style={styles.collapseIcon}>
                {showConnInstructions ? "−" : "+"}
              </Text>
            </TouchableOpacity>
            {showConnInstructions && (
              <View style={styles.instructionContent}>
                <Text style={styles.infoText}>
                  1. Connect your phone to WiFi network: "LoRaRangeTest"
                </Text>
                <Text style={styles.infoText}>2. Password: lora12345</Text>
                <Text style={styles.infoText}>
                  3. Tap "Connect to ESP32" below
                </Text>
                <Text style={styles.infoText}>
                  4. If connection fails, ESP32 IP may be different
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Start Location */}
        {startLocation && (
          <View style={styles.locationBox}>
            <Text style={styles.sectionTitle}>Start Location</Text>
            <Text style={styles.locationText}>
              Lat: {startLocation.latitude.toFixed(6)}
            </Text>
            <Text style={styles.locationText}>
              Lon: {startLocation.longitude.toFixed(6)}
            </Text>
          </View>
        )}

        {/* Current Location & Distance */}
        {currentLocation && (
          <View style={styles.locationBox}>
            <Text style={styles.sectionTitle}>Current Location</Text>
            <Text style={styles.locationText}>
              Lat: {currentLocation.latitude.toFixed(6)}
            </Text>
            <Text style={styles.locationText}>
              Lon: {currentLocation.longitude.toFixed(6)}
            </Text>
            {startLocation && (
              <Text style={styles.distanceText}>
                Distance: {distance.toFixed(2)} meters
              </Text>
            )}
          </View>
        )}

        {/* Statistics */}
        <View style={styles.statsBox}>
          <Text style={styles.sectionTitle}>Statistics</Text>
          <StatRow
            label="Packets Received"
            value={packetsReceived.toString()}
          />
          <StatRow label="Packets Sent" value={packetsSent.toString()} />
          <StatRow label="Packets Lost" value={packetsLost.toString()} />
          <StatRow label="Avg Latency" value={`${avgLatency.toFixed(2)} ms`} />
          <StatRow
            label="Recent Latency"
            value={`${recentLatency.toFixed(2)} ms`}
          />
          <StatRow label="RSSI" value={`${rssi} dBm`} />
          <StatRow label="SNR" value={`${snr.toFixed(2)} dB`} />
        </View>
        {/* Packet logs (CSV export / share) */}
        <View style={[styles.statsBox, { marginBottom: 10 }]}>
          <Text style={styles.sectionTitle}>Packet Logs</Text>
          <Text style={styles.locationText}>
            Logged packets: {packetLogs.length}
          </Text>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginTop: 8,
            }}
          >
            <TouchableOpacity
              style={[styles.button, styles.exportButton]}
              onPress={exportCsvFile}
            >
              <Text style={styles.buttonText}>Export CSV</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.shareButton]}
              onPress={shareCsv}
            >
              <Text style={styles.buttonText}>Share CSV</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.clearButton]}
              onPress={() => setPacketLogs([])}
            >
              <Text style={styles.buttonText}>Clear</Text>
            </TouchableOpacity>
          </View>
        </View>
        {/* Control Buttons */}
        <View style={styles.buttonContainer}>
          {!isConnected ? (
            <TouchableOpacity
              style={[styles.button, styles.scanButton]}
              onPress={connectToDevice}
              disabled={isConnecting}
            >
              <Text style={styles.buttonText}>
                {isConnecting ? "Connecting..." : "Connect to ESP32"}
              </Text>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity
                style={[styles.button, styles.recordButton]}
                onPress={recordStartLocation}
              >
                <Text style={styles.buttonText}>Record Start Location</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.disconnectButton]}
                onPress={disconnect}
              >
                <Text style={styles.buttonText}>Disconnect</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const StatRow = ({ label, value }) => (
  <View style={styles.statRow}>
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={styles.statValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 20,
    color: "#333",
  },
  statusContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    padding: 10,
    backgroundColor: "#fff",
    borderRadius: 8,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#333",
  },
  infoBox: {
    marginBottom: 20,
    padding: 15,
    backgroundColor: "#fff3cd",
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: "#ffc107",
  },
  instructionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  collapseIcon: {
    fontSize: 20,
    fontWeight: "700",
    color: "#856404",
    paddingHorizontal: 6,
  },
  instructionContent: {
    marginTop: 8,
  },
  infoText: {
    fontSize: 14,
    color: "#856404",
    marginVertical: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 10,
    color: "#333",
  },
  locationBox: {
    padding: 15,
    marginBottom: 15,
    backgroundColor: "#fff",
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: "#4CAF50",
  },
  locationText: {
    fontSize: 14,
    color: "#666",
    marginVertical: 2,
  },
  distanceText: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#2196F3",
    marginTop: 8,
  },
  statsBox: {
    padding: 15,
    marginBottom: 20,
    backgroundColor: "#fff",
    borderRadius: 8,
  },
  statRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  statLabel: {
    fontSize: 14,
    color: "#666",
  },
  statValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333",
  },
  buttonContainer: {
    marginTop: 10,
  },
  button: {
    padding: 15,
    borderRadius: 8,
    marginVertical: 8,
    alignItems: "center",
  },
  scanButton: {
    backgroundColor: "#2196F3",
  },
  recordButton: {
    backgroundColor: "#4CAF50",
  },
  disconnectButton: {
    backgroundColor: "#F44336",
  },
  exportButton: {
    backgroundColor: "#607D8B",
  },
  shareButton: {
    backgroundColor: "#009688",
  },
  clearButton: {
    backgroundColor: "#9E9E9E",
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
});

export default App;
