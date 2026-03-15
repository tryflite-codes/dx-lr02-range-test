/*
 * ESP32 LoRa Range Test - Mobile Unit (Ping Initiator)
 *
 * Mobile unit sends ping packets to the base station.
 * Base station simply echoes packets back (pong).
 * Mobile calculates latency and logs stats.
 */

#include <WiFi.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>
#include <SPI.h>
#include <SD.h>

/* SD CARD SPI */
#define SD_CS    5
#define SD_MOSI  23
#define SD_MISO  19
#define SD_SCK   18

/* LORA SERIAL */
#define LORA_RX    34
#define LORA_TX    14
#define LORA_BAUD  115200

#define LED_PIN 15

#define PING_INTERVAL 1000
#define PING_TIMEOUT 500

/* WIFI AP */
const char* ssid = "LoRaRangeTest";
const char* password = "lora12345";

/* SERVER */
AsyncWebServer server(81);
AsyncWebSocket ws("/");

/* PACKET STRUCTURE */
struct Packet {
  uint32_t sequence;
  uint32_t timestamp_ms;
  uint8_t packet_type; // 0 ping, 1 pong
};

#define PACKET_START_BYTE 0xAA

/* STATISTICS */
uint32_t packets_sent = 0;
uint32_t packets_received = 0;
uint32_t packets_lost = 0;

uint32_t total_latency_ms = 0;
uint32_t latency_samples = 0;
float avg_latency_ms = 0;
uint32_t latency = 0;

uint32_t current_ping_sequence = 0;
uint32_t pending_ping_time = 0;
bool ping_waiting = false;

/* RADIO STATS */
int last_rssi = 0;
float last_snr = 0;

/* SD LOGGING */
int session_id = 0;
uint32_t timestamp_offset = 0;
String csv_filename;

/* SERIAL RX */
uint8_t rx_buffer[64];
uint8_t rx_index = 0;
bool packet_sync = false;

/* TIMERS */
unsigned long last_ping = 0;
unsigned long last_ws_update = 0;

void error() {
  while(1) {
 digitalWrite(LED_PIN, HIGH);  // change state of the LED by setting the pin to the HIGH voltage level
  delay(200);                      // wait for a second
  digitalWrite(LED_PIN, LOW);   // change state of the LED by setting the pin to the LOW voltage level
  delay(200);       
  } 
}
/* -------------------------------------------------- */

void sendWebSocketStats();

/* -------------------------------------------------- */

void webSocketEvent(AsyncWebSocket * server,
                    AsyncWebSocketClient * client,
                    AwsEventType type,
                    void * arg,
                    uint8_t * data,
                    size_t len)
{
  if(type == WS_EVT_CONNECT)
  {
    IPAddress ip = client->remoteIP();
    Serial.printf("[%u] Connected %d.%d.%d.%d\n",
                  client->id(),
                  ip[0], ip[1], ip[2], ip[3]);

    sendWebSocketStats();
  }
}

/* -------------------------------------------------- */

void setupSD()
{
    pinMode(LED_PIN, OUTPUT);

  SPI.begin(SD_SCK, SD_MISO, SD_MOSI, SD_CS);

  if (!SD.begin(SD_CS))
  {
    error();
    Serial.println("SD init failed");
    return;
  }

  Serial.println("SD initialized");

  File sessFile = SD.open("/session.txt", FILE_READ);

  if (sessFile)
  {
    session_id = sessFile.parseInt();
    sessFile.close();
  }

  session_id++;

  sessFile = SD.open("/session.txt", FILE_WRITE);

  if (sessFile)
  {
    sessFile.println(session_id);
    sessFile.close();
  }

  csv_filename = "/stats_" + String(session_id) + ".csv";

  File file = SD.open(csv_filename.c_str(), FILE_WRITE);

  if (file)
  {
    file.println("session_id,timestamp_ms,packets_sent,packets_received,packets_lost,avg_latency_ms,recent_latency_ms,rssi,snr");
    file.close();
  }
}

/* -------------------------------------------------- */

void setupWiFi()
{
  WiFi.mode(WIFI_AP);
  WiFi.softAP(ssid, password);

  IPAddress IP = WiFi.softAPIP();

  Serial.print("AP IP: ");
  Serial.println(IP);

  ws.onEvent(webSocketEvent);
  server.addHandler(&ws);

  server.begin();
}

/* -------------------------------------------------- */

void sendPing()
{
  if (ping_waiting) return;

  Packet ping;

  ping.sequence = current_ping_sequence++;
  ping.timestamp_ms = millis();
  ping.packet_type = 0;

  Serial1.write(PACKET_START_BYTE);
  Serial1.write((uint8_t*)&ping, sizeof(Packet));

  pending_ping_time = ping.timestamp_ms;
  ping_waiting = true;

  packets_sent++;

  Serial.print("Ping sent #");
  Serial.println(ping.sequence);
}

/* -------------------------------------------------- */

void processPong(Packet *packet)
{
  if (!ping_waiting) return;

  if (packet->sequence != current_ping_sequence - 1)
  {
    packets_lost++;
    return;
  }

  latency = millis() - pending_ping_time;

  total_latency_ms += latency;
  latency_samples++;

  avg_latency_ms = (float)total_latency_ms / latency_samples;

  packets_received++;

  ping_waiting = false;

  Serial.print("Pong received #");
  Serial.print(packet->sequence);
  Serial.print(" latency=");
  Serial.print(latency);
  Serial.println(" ms");
}

/* -------------------------------------------------- */

void checkForPackets()
{
  while (Serial1.available())
  {
    uint8_t byte = Serial1.read();

    if (byte == PACKET_START_BYTE)
    {
      packet_sync = true;
      rx_index = 0;
      continue;
    }

    if (!packet_sync) continue;

    rx_buffer[rx_index++] = byte;

    if (rx_index >= sizeof(Packet))
    {
      Packet* packet = (Packet*)rx_buffer;

      if (packet->packet_type == 1)
      {
        processPong(packet);
      }

      packet_sync = false;
      rx_index = 0;
    }
  }
}

/* -------------------------------------------------- */

void writeStatsToSD()
{
  File file = SD.open(csv_filename.c_str(), FILE_APPEND);

  if (!file) {
    Serial.println("Could not write to file");
    digitalWrite(LED_PIN, HIGH);
    return;
  };

  file.print(session_id);
  file.print(",");

  file.print(timestamp_offset + millis());
  file.print(",");

  file.print(packets_sent);
  file.print(",");

  file.print(packets_received);
  file.print(",");

  file.print(packets_lost);
  file.print(",");

  file.print(avg_latency_ms,2);
  file.print(",");

  file.print(latency,2);
  file.print(",");

  file.print(last_rssi);
  file.print(",");

  file.println(last_snr,2);

  file.close();

  Serial.println("Wrote to file");
}

/* -------------------------------------------------- */

void sendWebSocketStats()
{
  String stats = "{";

  stats += "\"packets_sent\":" + String(packets_sent) + ",";
  stats += "\"packets_received\":" + String(packets_received) + ",";
  stats += "\"packets_lost\":" + String(packets_lost) + ",";
  stats += "\"avg_latency_ms\":" + String(avg_latency_ms,2) + ",";
  stats += "\"recent_latency_ms\":" + String(latency,2) + ",";
  stats += "\"rssi\":" + String(last_rssi) + ",";
  stats += "\"snr\":" + String(last_snr,2);

  stats += "}";

  ws.textAll(stats);
}

/* -------------------------------------------------- */

void setup()
{
  Serial.begin(115200);

  Serial1.begin(LORA_BAUD, SERIAL_8N1, LORA_RX, LORA_TX);

  Serial.println("Mobile Range Test");

  setupWiFi();
  setupSD();
}

/* -------------------------------------------------- */

void loop()
{
  checkForPackets();

  unsigned long now = millis();

  // Check for timeout
  if (ping_waiting && now - pending_ping_time > PING_TIMEOUT)
  {
    Serial.println("Ping timeout");

    packets_lost++;
    ping_waiting = false;
  }

  // Send next ping
  if (!ping_waiting && now - last_ping > PING_INTERVAL)
  {
    sendPing();
    last_ping = now;
  }

  if (millis() - last_ws_update > 1000)
  {
    sendWebSocketStats();
    writeStatsToSD();

    last_ws_update = millis();
  }

  ws.cleanupClients();
}