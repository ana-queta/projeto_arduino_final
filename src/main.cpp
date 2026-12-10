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
  // iniciamos a comunicação com o computador.
  Serial.begin(9600);
}

void loop()
{
  // o mesmo pino envia o sinal e recebe o eco.
  pinMode(DISTANCE_PIN, OUTPUT);
  digitalWrite(DISTANCE_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(DISTANCE_PIN, HIGH);
  delayMicroseconds(12);
  digitalWrite(DISTANCE_PIN, LOW);

  pinMode(DISTANCE_PIN, INPUT);
  // esperamos pelo eco até ao limite de tempo definido.
  const unsigned long echoTime = pulseIn(DISTANCE_PIN, HIGH, ECHO_TIMEOUT_US);

  if (echoTime == 0)
  {
    // sem eco, apagamos os leds e avisamos o computador.
    for (byte i = 0; i < NUM_LEDS; i++)
    {
      leds.setColorRGB(i, 0, 0, 0);
    }
    Serial.println("No echo");
  }
  else
  {
    // convertemos o tempo do eco em centímetros.
    const unsigned long distanceCm = echoTime / 58UL;
    // a distância define a posição entre vermelho e verde.
    const float colorPosition =
        distanceCm <= MIN_COLOR_DISTANCE_CM
            ? 0.0f
            : distanceCm >= MAX_COLOR_DISTANCE_CM
                  ? 1.0f
                  : static_cast<float>(distanceCm - MIN_COLOR_DISTANCE_CM) /
                        (MAX_COLOR_DISTANCE_CM - MIN_COLOR_DISTANCE_CM);
    const float hue = colorPosition / 3.0f;

    // aplicamos a mesma cor aos cinco leds.
    for (byte i = 0; i < NUM_LEDS; i++)
    {
      leds.setColorHSB(i, hue, 1.0f, 0.5f);
    }

    // enviamos a distância e a cor para a interface web.
    Serial.print("Distance: ");
    Serial.print(distanceCm);
    Serial.print(" cm, hue: ");
    Serial.println(hue, 4);
  }

  // esperamos antes de começar a próxima leitura.
  delay(60);
}
