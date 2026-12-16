# Prévia em estilo de peças

Referência visual: prancha de montagem Renovar `MTG-OROZIMBO-REV00.pdf`.

A planta e o corte da solicitação usam a mesma fonte única
(`app/public/previa/desenho.js`) no site e no PDF do resumo. O desenho é
esquemático, sem escala e sem seção inventada: seções, armação e fundação
são dimensionadas no anteprojeto.

## Planta de locação / cobertura

- Frente/rua à esquerda e fundo à direita.
- Eixos por letra ao longo do comprimento e por número na largura.
- Pilares do perímetro identificados como `P`, com sapata `S` sob cada um.
- Vigas de contorno; quando o adicional de baldrame está marcado, os
  trechos correspondentes aparecem como peças `V`.
- Vigas dos pórticos `VT`, terças `T`, mezanino quando marcado, portões,
  divisa, calha e beiral/marquise em leitura secundária.
- Cotas vermelhas entre eixos e totais do comprimento e da largura.
- Vãos técnicos da ficha são usados quando fecham o comprimento; sem
  eles, a divisão em módulos é apenas esquemática.

## Corte do pórtico

- Pilares nascem da sapata com cálice abaixo do térreo.
- Térreo no nível `0,00 m`; início do console no pé-direito da ficha; cumeeira ou
  lado alto quando aplicável.
- Fundação abaixo do térreo. A cota negativa só aparece quando
  `tecnico.profundidadeBasePilar` vem informado; sem esse dado, o desenho
  mostra a fundação enterrada sem inventar profundidade.
- Viga pré-moldada maciça inclinada `VT`, nunca treliça metálica.
- Terças sobre a viga, baldrame quando marcado, cotas vermelhas de vão,
  altura e inclinação.

## PDF do resumo

O resumo sai em duas páginas para manter a leitura das peças: página 1
com dados e planta grande; página 2 com corte grande, lados, níveis e
fundação. Planta e corte continuam sendo exatamente os da prévia do site.
