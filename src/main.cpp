#include <Arduino.h>
#include <ChainableLED.h>

constexpr uint8_t DISTANCE_PIN = 8;
constexpr uint8_t RGB_CLOCK_PIN = 5;
constexpr uint8_t RGB_DATA_PIN = 6;
constexpr byte NUM_LEDS = 5;
constexpr unsigned int MIN_COLOR_DISTANCE_CM = 2;
constexpr unsigned int MAX_COLOR_DISTANCE_CM = 30;
constexpr unsigned long ECHO_TIMEOUT_US = 30000UL;

ChainableLED leds(RGB_CLOCK_PIN, RGB_DATA_PIN, NUM_LEDS);

void setup()
{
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
    for (byte i = 0; i < NUM_LEDS; i++)
    {
      leds.setColorRGB(i, 0, 0, 0);
    }
    Serial.println("No echo");
  }
  else
  {
    const unsigned long distanceCm = echoTime / 58UL;
    const float colorPosition =
        distanceCm <= MIN_COLOR_DISTANCE_CM
            ? 0.0f
            : distanceCm >= MAX_COLOR_DISTANCE_CM
                  ? 1.0f
                  : static_cast<float>(distanceCm - MIN_COLOR_DISTANCE_CM) /
                        (MAX_COLOR_DISTANCE_CM - MIN_COLOR_DISTANCE_CM);
    const float hue = colorPosition / 3.0f;

    for (byte i = 0; i < NUM_LEDS; i++)
    {
      leds.setColorHSB(i, hue, 1.0f, 0.5f);
    }

    Serial.print("Distance: ");
    Serial.print(distanceCm);
    Serial.print(" cm, hue: ");
    Serial.println(hue, 4);
  }

  delay(60);
}
