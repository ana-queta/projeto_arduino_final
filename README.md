# Pulso

> Um objeto que muda de cor quando alguém se aproxima e pulsa com o som, para tornar a presença e a voz visível.

![Fotografia principal do protótipo](media/foto-principal.jpg)

**Dupla:** Ana Rita Queta · Mariia Novytska · Leonor Dias \
**Turma:** TL\
**Design de Inovação · Exercício Final de Computação Física · ESELx 2026/27**

---

## a) Conceito / Motivação

O objeto "Pulso" transforma a presença física em uma experiência sensível e simbólica. Ao aproximar ou afastar uma pessoa do sensor, a distância é convertida numa escala cromática, de vermelho a verde, que torna visível aquilo que normalmente permanece no plano da proximidade e da relação entre corpos e espaço. O projeto destina-se a visitantes de uma exposição ou instalação interactiva e pretende provocar curiosidade, atenção ao gesto e consciência da própria posição no ambiente.

Na interface web, o som ambiente faz pulsar e movimentar um coração composto por partículas de caracteres ASCII, que se deslocam e variam de dimensão com o som. A composição tipográfica dá forma visual à voz e relaciona presença e afecto num campo único: o utilizador não apenas observa o objeto, mas participa nele através da proximidade e do som. A instalação explora, assim, uma forma de comunicação não verbal, em que pequenas alterações físicas produzem mudanças de cor, ritmo e movimento.

## b) Referências

- **[Rafael Lozano-Hemmer, _Voice Array_ (2011), Subsculpture 13](https://www.lozano-hemmer.com/voice_array.php)** - Inspira-nos a relação entre som, luz e presença, e a ideia de que uma ação individual pode ganhar vida num espaço partilhado.

- **[Kyung Yun Choi e Hiroshi Ishii, _The Stranger -........ -.-..- -. –...-_ (2023)](https://doi.org/10.1145/3563703.3596648)** - altera a perceção do próprio gesto e transforma uma ação física ou vocal numa presença visual que parece responder ao utilizador.

![](media/ref1.jpg)
![](media/ref2.jpg)

## c) Inputs / Outputs

### Componentes

| Componente | Quantidade | Função no projeto | Input / Output |
|------------|-----------:|-------------------|----------------|
| Arduino UNO | 1 | Lê a distância, controla os LEDs e comunica com o computador por série | Input / Output |
| Grove Base Shield | 1 | Liga o sensor e o módulo RGB ao Arduino | — |
| Grove Ultrasonic Ranger | 1 | Mede a distância da pessoa ao objeto | Input |
| Grove Chainable RGB LED | 1 módulo (5 LEDs) | Representa a distância através da cor | Output |
| Computador com microfone | 1 | Capta o som para animar o coração ASCII na interface web | Input (web) |
| Cabo USB e cabos Grove | 1 conjunto | Alimentação, comunicação série e ligações entre componentes | — |

### Ligação ao computador (se existir)


| Sentido | O que circula pela porta série | Exemplo |
|---------|--------------------------------|---------|
| Arduino → Computador | Distância em centímetros e matiz (`hue`), a 9600 baud; envia `No echo` quando não há leitura. | `Distance: 12 cm, hue: 0.3571` — a interface web usa estes valores para atualizar a cor. |

- **Sketch p5.js:** [link para o repositório](https://github.com/ana-queta/projeto_arduino_final)
- **GitHub Pages:** [URL da página]()

### Interface web

A interface em [`web/index.html`](web/index.html) cria um coração de partículas ASCII que se deslocam e variam de tamanho conforme a amplitude captada pelo microfone. O áudio é analisado localmente no navegador e não é enviado ao Arduino. Quando ligado, o Arduino envia pela Web Serial, a 9600 baud, as medições de distância e `hue`, que determinam a cor dos LEDs RGB e da visualização na página.

Aceda à interface através do link GitHub Pages acima. Para usar o microfone e a porta série, utilize Chrome ou Edge e autorize as permissões solicitadas. Feche o Serial Monitor antes de ligar o navegador, porque ambos não podem usar a porta série ao mesmo tempo.

## Esquema do circuito

[Esquema desenhado (Tinkercad, Fritzing ou à mão) e/ou fotografia legível da montagem. Indicar os pinos usados.]

![Esquema do circuito](media/esquema.png)

| Pino do Arduino | Ligado a |
|-----------------|----------|
| D8 | Sinal de trigger/eco do Grove Ultrasonic Ranger, ligado à porta D8 do Grove Base Shield |
| D5 (clock) / D6 (data) | Grove Chainable RGB LED com 5 LEDs, ligado à porta D5 do Grove Base Shield |
| 5V / GND | Alimentação do Grove Base Shield e massa comum (GND) do circuito |

O sketch lê a distância continuamente e muda a cor do RGB: vermelho a 2 cm,
verde a 30 cm ou mais, com transição gradual entre os dois. Sem eco, os LEDs
apagam-se.

## d) MCU + Algoritmo

### Como funciona

No `setup()`, o Arduino inicia a comunicação série a 9600 baud. Em cada ciclo do `loop()`, envia um pulso pelo pino D8 e mede o tempo de retorno do eco, com um limite de 30 ms. Se não receber eco, apaga os cinco LEDs e envia `No echo` pela porta série. Caso contrário, converte o tempo em distância, calcula uma cor entre vermelho (2 cm ou menos) e verde (30 cm ou mais), aplica-a aos LEDs e envia a distância e o valor `hue` para o computador. Depois espera 60 ms e repete o ciclo.

```text
INICIAR comunicação série a 9600 baud
REPETIR
  ENVIAR pulso ultrassónico pelo pino D8 e medir o eco (máx. 30 ms)
  SE não houver eco
    APAGAR os 5 LEDs e enviar "No echo"
  SENÃO
    CONVERTER o tempo do eco em distância
    MAPEAR a distância para uma cor entre vermelho (≤ 2 cm) e verde (≥ 30 cm)
    APLICAR a cor aos LEDs e enviar distância e hue pela porta série
  ESPERAR 60 ms
```

### Calibração

O sketch calcula a distância através do tempo do eco (`echoTime / 58`) e usa os limites definidos no código para mapear a cor; estes valores são parâmetros do projeto, não medições de uma calibração experimental.

| Situação | Distância lida | Resposta |
|----------|---------------:|----------|
| Muito próximo | 2 cm ou menos | Vermelho |
| Intervalo de transição | Entre 2 cm e 30 cm | Transição gradual de vermelho para verde |
| Afastado | 30 cm ou mais | Verde |
| Sem eco | Sem leitura válida | LEDs apagados |

**Limites definidos no código:** 2 cm (vermelho) e 30 cm (verde).

### Código

O código está em [`src/main.cpp`](src/main.cpp) (projeto PlatformIO) e está comentado.

## e) Referências técnicas

- **[Grove Ultrasonic Ranger — Seeed Studio](https://wiki.seeedstudio.com/Grove-Ultrasonic_Ranger/)** — Documenta o sinal único de trigger/eco e como calcular a distância a partir da duração do eco,aplicámos este princípio à leitura no pino D8.
- **[Grove Chainable RGB LED — Seeed Studio](https://wiki.seeedstudio.com/Grove-Chainable_RGB_LED/)** — usámos essa ligação nos pinos D6 e D5.
- **[Grove Chainable RGB LED library — Seeed Studio](https://github.com/Seeed-Studio/Grove_Chainable_RGB_LED)** — Biblioteca Arduino incluída no projeto pelo PlatformIO; usamos `ChainableLED` e `setColorHSB()` para controlar os cinco LEDs.

## Registo do protótipo

[Fotografias do protótipo e vídeo de demonstração (máx. 60 s).]

![Protótipo em uso](media/prototipo-01.jpg)

**Vídeo:** [link para YouTube / Vimeo, ou ficheiro em `media/`]

## Processo

Dificuldades, iterações e decisões: o que não funcionou à primeira, o que mudou e porquê.

- **Iteração 1:** Começámos a trabalhar com uma ideia diferente, mas com o mesmo conceito. Queríamos implementar um tradutor de voz para código Morse, mas, após algumas experiências e tentativas, não funcionou como queríamos. A tradução era demasiado lenta para a fala humana e não funcionava bem visualmente. Por isso, tivemos uma nova ideia após discutirmos em grupo.
- **Iteração 2:** [ ]

## Uso de IA

No nosso grupo, utilizámos o Copilot e o Gemini como apoio para desenvolver as nossas ideias, esclarecer dúvidas e aprender ao longo do projeto. Revimos e alterámos as sugestões sempre que necessário.

---

## Como reproduzir este projeto

1. Clonar o repositório e abri-lo no VSCode com a extensão **PlatformIO** (**PIO Home → Projects → Add Existing**).
2. Montar o circuito segundo o [esquema](#esquema-do-circuito).
3. Ligar o Arduino por USB e fazer **Upload**.
4. Abrir o **Serial Monitor** (9600 baud) para ver os valores lidos.

Guia completo: [Computação Física com Arduino](https://hacktoimprove.com/classes/Recursos/ComputacaoFisicaArduino/)
