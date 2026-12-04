#include <Arduino.h>

constexpr uint8_t DISTANCE_PIN = 4;
constexpr uint8_t LED_PIN = 8;
constexpr unsigned int DISTANCE_THRESHOLD_CM = 20;
constexpr unsigned long ECHO_TIMEOUT_US = 30000UL;

void setup()
{
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
}

void loop()
{
  // Single-I/O ultrasonic sensors use the same pin for trigger and echo.
  pinMode(DISTANCE_PIN, OUTPUT);
  digitalWrite(DISTANCE_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(DISTANCE_PIN, HIGH);
  delayMicroseconds(12);
  digitalWrite(DISTANCE_PIN, LOW);

  pinMode(DISTANCE_PIN, INPUT);
  const unsigned long echoTime = pulseIn(DISTANCE_PIN, HIGH, ECHO_TIMEOUT_US);

  if (echoTime == 0)
  {
    digitalWrite(LED_PIN, LOW);
    Serial.println("No echo");
  }
  else
  {
    const unsigned long distanceCm = echoTime / 58UL;
    const bool objectIsNear = distanceCm < DISTANCE_THRESHOLD_CM;
    digitalWrite(LED_PIN, objectIsNear ? HIGH : LOW);
    Serial.print("Distance: ");
    Serial.print(distanceCm);
    Serial.println(" cm");
  }

  delay(60);
}
