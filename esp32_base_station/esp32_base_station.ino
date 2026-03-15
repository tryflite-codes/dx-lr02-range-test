/*
 * ESP32 LoRa Range Test - Base Station (Ponger)
 *
 * Receives ping packets from the mobile station
 * and immediately echoes them back as pong packets.
 */

#include <Arduino.h>

/* LORA SERIAL */
#define LORA_RX    16
#define LORA_TX    17
#define LORA_BAUD  115200

/* PACKET STRUCTURE (must match mobile) */
struct Packet {
  uint32_t sequence;
  uint32_t timestamp_ms;
  uint8_t packet_type; // 0 = ping, 1 = pong
};

#define PACKET_START_BYTE 0xAA

/* SERIAL RX BUFFER */
uint8_t rx_buffer[64];
uint8_t rx_index = 0;
bool packet_sync = false;

void setup() {
  Serial.begin(115200);
  while(!Serial);

  Serial.println("LoRa Range Test - Base Station (Ponger)");

  Serial1.begin(LORA_BAUD, SERIAL_8N1, LORA_RX, LORA_TX);

  Serial.println("LoRa UART ready");
}

void loop() {
  checkForPackets();
}

/* -------------------------------------------------- */

void checkForPackets() {

  while (Serial1.available()) {

    uint8_t byte = Serial1.read();

    // Detect packet start
    if (byte == PACKET_START_BYTE) {
      packet_sync = true;
      rx_index = 0;
      continue;
    }

    if (!packet_sync) continue;

    rx_buffer[rx_index++] = byte;

    if (rx_index >= sizeof(Packet)) {

      Packet* packet = (Packet*)rx_buffer;

      if (packet->packet_type == 0) {  // ping received

        Serial.print("Ping received #");
        Serial.println(packet->sequence);

        // Convert to pong
        packet->packet_type = 1;

        // Send back
        Serial1.write(PACKET_START_BYTE);
        Serial1.write((uint8_t*)packet, sizeof(Packet));

        Serial.print("Pong sent #");
        Serial.println(packet->sequence);
      }

      // Reset for next packet
      packet_sync = false;
      rx_index = 0;
    }
  }
}