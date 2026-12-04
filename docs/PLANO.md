# Bunker Idle — Plano do Jogo (GDD v0.1)

> Nome provisório. Jogo idle de sobrevivência para navegador, pensado primeiro para celular (retrato) e funcionando bem no PC.

---

## 1. Resumo em 30 segundos

- Uma equipe de **5 heróis** luta sozinha contra ondas de **zumbis mágicos**, mesmo com o jogo fechado (progresso offline).
- Cada herói tem uma **classe** (como luta) e uma **profissão** (o que encontra nos zumbis).
- Os **materiais** que caem são usados na **Síntese**: você combina materiais e sai um **item aleatório**.
- **Bunkers** são masmorras: **1 entrada grátis por dia**. A **Chave de Bunker** (drop super raro) dá entradas extra.
- **Créditos** são a moeda premium e a moeda do **mercado entre jogadores**. Só são obtidos comprando ou no **Passe Iniciante (R$ 10)**.
- **Objetivo:** atravessar **6 capítulos** e derrotar o **Paciente Zero** na zona 30 (ver 10d).

---

## 2. Loop principal

```
Heróis lutam (auto) → zumbis caem → ouro + XP + materiais
        ↑                                   ↓
   equipar itens  ←  Síntese (aleatória)  ←  materiais
        ↓
 avançar de zona  →  chefe da zona  →  nova zona (zumbis mais fortes)

 1x por dia (ou com Chave): Bunker → baú de prêmios
 A qualquer momento: Mercado → vender/comprar itens por Créditos
```

**Sessão típica no celular (2–5 min):** abrir → coletar ganhos offline → abrir baús → sintetizar → trocar equipamento → entrar no Bunker do dia → fechar.

---

## 3. Combate idle

- Combate automático em tempo real, com batalhas visíveis (como na referência *Valor Idle*).
- **Zonas** com 10 ondas + 1 chefe. Derrotar o chefe desbloqueia a próxima zona.
- Se a equipe não aguenta o chefe, fica farmando a última onda (é a "parede" que obriga a melhorar).
- **Progresso offline:** calculado pelo servidor a partir do tempo fora (máx. 8h no início, aumenta com melhorias). Simulação simplificada: `kills/s × tempo × tabela de drops`.
- **Poder (⚡):** número único que resume a força da equipe, para o jogador comparar rápido.

### Zumbis mágicos (5 elementos)

| Elemento | Zumbi | Magia | Fraco contra |
|---|---|---|---|
| 🔥 Fogo | Carbonizado | Explode ao morrer (dano em área) | Gelo |
| ❄️ Gelo | Gélido | Diminui o ataque dos heróis | Fogo |
| ☣️ Tóxico | Pútrido | Veneno contínuo | Eletricidade |
| ⚡ Elétrico | Faísca | Atordoa um herói | Tóxico |
| 🌑 Sombra | Sombrio | Fica invisível / esquiva | Luz (Médico) |

- Cada zona tem 1–2 elementos dominantes → incentiva trocar a equipe.
- **Chefes** têm 2 magias e uma mecânica (ex.: escudo que só cai com dano do elemento certo).
- Variantes: comum, **Mutante** (mais forte, drop melhor), **Anômalo** (raro, brilho, drop garantido de Essência).

---

## 4. Heróis

Cada herói = **Classe** + **Profissão** + **Raridade** + **Elemento**.

### Classes (como luta)

| Classe | Papel | Habilidade especial (exemplo) |
|---|---|---|
| Guarda | Tanque | *Barricada:* puxa a atenção e reduz dano à equipe |
| Atirador | Dano a 1 alvo | *Tiro na Cabeça:* crítico garantido a cada 5 ataques |
| Incendiário | Dano em área | *Coquetel:* área de fogo no chão |
| Médico | Cura | *Kit de Trauma:* cura o herói mais ferido; dano de Luz |
| Engenheiro | Invocador | *Torreta:* coloca uma torreta durante 10 s |
| Batedor | Velocidade / esquiva | *Emboscada:* ataca primeiro e marca o alvo (+dano recebido) |

### Profissões (o que encontra — influencia drops)

| Profissão | Bônus de drop | Material principal |
|---|---|---|
| Mecânico | +% Sucata e Peças | Metal |
| Costureiro | +% Tecido e Couro | Tecido |
| Farmacêutico | +% Químicos e Ervas | Químicos |
| Eletricista | +% Fios e Circuitos | Eletrônica |
| Ocultista | +% Essência Mágica (dos zumbis) | Essência |
| Saqueador | +% Ouro e +sorte em baús | Ouro |

- O bônus da profissão **cresce com o nível do herói** e com a **Ferramenta** equipada.
- Ter profissões diferentes na equipe = drops variados. Repetir profissões = foco num material (escolha estratégica).
- **Raridades:** Comum → Raro → Épico → Lendário. Raridade aumenta atributos base e desbloqueia uma 2ª passiva.
- Heróis obtêm-se por progressão (zonas, Bunkers, eventos) e por **fragmentos** que caem no jogo.

---

## 5. Materiais

| Tier | Metal | Tecido | Químicos | Eletrônica | Essência |
|---|---|---|---|---|---|
| T1 | Sucata | Trapos | Álcool | Fios | Resíduo Mágico |
| T2 | Peças | Couro | Ervas Mutantes | Circuitos | Essência Fraca |
| T3 | Liga Leve | Kevlar | Soro | Baterias | Essência Pura |
| T4 | Titânio | Nanofibra | Antídoto Raro | Núcleo de Energia | Cristal Mutante |

- Zonas mais avançadas → tiers mais altos.
- **Elemento do zumbi** também marca o material (ex.: Essência *de Fogo*), usado para dar elemento ao item sintetizado.
- 3 materiais de um tier podem ser **refinados** em 1 do tier seguinte (sumidouro de materiais).
- **Vender sobras:** tudo acima de 50 de cada material vira ouro (T1 ≈ 4 · T4 ≈ 190 por unidade).

---

## 6. Síntese com receitas (Oficina) ✅

- **16 plantas** (4 tipos de item × 4 tiers). As 4 de tier 1 vêm conhecidas; as outras caem de **chefes (25%)**, **anômalos (5%)** e **baús do Bunker** (ferro 35%, ouro garantido). Coleção: "Plantas 4/16".
- Cada receita tem **materiais + ouro** (200 / 1.500 / 8.000 / 30.000) e fabrica um item com nome (ex.: *Facão de Sucata*).
- A sorte decide só a **raridade** e o valor dentro de **faixas mostradas antes** (tabela por raridade).
- **Catalisadores**: até 2 Essências aumentam a chance de raridade alta.
- **Pity**: 50 fabricações sem Épico → Épico garantido.
- **Receitas fracas:** 2 tiers abaixo da melhor conhecida para o mesmo espaço ficam marcadas "fraco" e fora da bolinha da Forja.
- **Animação**: materiais voam para a bancada, faíscas, flash da cor da raridade, carta vira; vibração em Épico/Lendário.

### Aprimorar itens (+1 a +10) ✅
- Cada + dá **+10%** dos atributos base. Custa ouro e material (do tipo do item), gastos mesmo se falhar.
- Chance: 100% até +3, depois 90 → 30%. **Falhar nunca baixa o nível.**

### Baús e missões diárias ✅ (o molho, etapa 2)
- **Baús guardados** (até 20): chefe dá sempre um (70% Madeira, 30% Ferro); Anômalo dá Madeira 50% das vezes. Offline não dá baús.
- Abrir: **Madeira** 3–5 materiais + ouro (10% planta) · **Ferro** 6–9 materiais, 1 Essência, 40% item, 25% planta · **Ouro** 10–14 materiais (alguns do tier acima), 2 Essências, item garantido, 60% planta.
- O ouro dos baús, missões e Bunker **cresce com a zona** (vale 20/60/200 baixas da zona, nunca menos que o valor antigo).
- **3 missões por dia** (reset 00:00 Brasília), sorteadas de 8 tipos (abater, chefe, anômalos, ouro, fabricar, aprimorar, abrir baús, Bunker). Cada uma dá **Baú de Ferro + ouro**; completar as 3 dá **Baú de Ouro**.
- Baús e chaves **nunca** se compram nem se trocam — só se ganham a jogar (regra legal).

### Heróis ★, recrutamento e Base ✅ (o molho, etapa 3)
- **★ de promoção:** nível máximo = 20 × (★+1). No teto, o XP para; promover custa ouro (1.500 × 3^★) + materiais da profissão + Essência (tier da zona ou maior) e dá **+10% ataque e vida**. Saves antigos recebem a ★ que o nível já exigia.
- **Recrutar:** Vó Dita (zona 5, 🪙20 mil), Caio (zona 10, 🪙150 mil), Mel (zona 15, 🪙800 mil), Seu Beto (zona 20, 🪙3 milhões). Chegam no nível 1.
- **Base:** Arsenal (+4% ataque/nível, até 20), Enfermaria (+4% vida/nível, até 20), Rádio (+0,2% de anômalos/nível, até 10), Depósito (+2h offline/nível, até 4). Custo cresce rápido (×1,8 a ×4 por nível).
- **Ouro:** offline rende **50%** do ouro; treino custa 25 × nível^2,2.

### Sons, juice e Evacuação ✅ (o molho, etapa 4)
- **Sons** gerados no navegador (Web Audio, sem arquivos): golpe, abate, chefe, baú, forja, nível, falha. Botão 🔊/🔇 no topo (guardado no aparelho).
- **Juice:** tela treme e pisca quando o chefe cai ("CHEFE DERROTADO!"), flash nos anômalos, "NÍVEL!" com faíscas quando um herói sobe.
- **🚁 Evacuação** (a partir da zona 10): recomeça na zona 1, zera ouro e níveis; ganha **🎖️ Medalhas = 2 × (zona − 9)^1,5** (zona 13 → 16, zona 20 → 72). Cada medalha: **+2% força e +3% ouro**, para sempre. Fica: itens, ★, Base, heróis recrutados, plantas, materiais, baús e missões.
- A tela de evacuar avisa quanto ouro vai sumir e oferece promover ★ / construir antes (o que fica para sempre).

## 7. Bunkers (masmorras)

- **1 entrada grátis por dia** (reset às 00:00, horário de Brasília).
- Bunker = 5 salas automáticas + chefe, com inimigos **3 zonas acima** da atual. A vida **não** recupera entre salas. Dura ~20 s–1 min (pode ver ou pular).
- O resultado é calculado de uma vez (seed determinístico) e a luta mostrada é a reprodução exata — o servidor poderá validar.
- Recompensa: **baú do Bunker** com itens, materiais de tier alto, fragmentos de herói e ouro. Qualidade depende de quão longe a equipe chega.
- Tipos de Bunker: **Militar** (zona 1, armas/metal), **Hospital** (zona 5, armaduras/químicos), **Laboratório** (zona 10, acessórios/essência), **Central Elétrica** (zona 15, ferramentas/eletrônica).
- Baú: Madeira (0–2 salas), Ferro (3–5, +1 item), Ouro (chefe vencido, +2 itens e materiais de tier acima).
- **Diários:** limpar as 6 salas acha o próximo diário da campanha que falta (até o capítulo mais longe alcançado).

### Chave de Bunker (item super raro)
- Dá **1 entrada extra** no Bunker.
- Drop: **0,0004% por zumbi comum**, **0,008% por chefe**, **0,02% por Anômalo** → **~1 chave por semana** (2h ativo + 8h offline por dia). Medido com `scripts/simulate-keys.ts`.
- Máximo de 3 chaves guardadas.

---

## 8. Economia e monetização

### Moedas
| Moeda | Como se ganha | Para quê |
|---|---|---|
| **Ouro** | Jogando | Subir nível de heróis, refinar, taxas de síntese |
| **Créditos (CR)** | **Só** comprando ou Passe Iniciante | Mercado entre jogadores, cosméticos |

### Passe Iniciante — R$ 10 (compra única)
- Créditos iniciais (ex.: 300 CR).
- 1 herói Raro exclusivo (cosmético diferente, sem ser mais forte que os outros Raros).
- +1 hora de limite offline, moldura de perfil.

### Pacotes de Créditos
- Ex.: R$ 5 / 10 / 25 / 50, pagos com **Pix** e cartão (Mercado Pago ou Stripe).

### Mercado entre jogadores
- Jogadores vendem **itens com atributos visíveis** por Créditos. O comprador vê exatamente o que compra.
- **Taxa de 10%** em cada venda (os Créditos da taxa são destruídos → controla inflação).
- Preço mínimo e máximo por raridade (evita lavagem/transferências disfarçadas).
- **Créditos nunca se convertem de volta em dinheiro real.** (Se fossem convertíveis, o jogo passa a ser tratado como serviço financeiro/apostas.)

### ⚠️ Cuidados legais no Brasil (ECA Digital — Lei 15.211/2025)
Não sou advogado; vale validar com um. O ECA Digital proíbe **caixas de recompensa (loot boxes)** — itens aleatórios obtidos com pagamento — em jogos acessíveis a menores de 18, e restringe **chat** para menores. Para o jogo ficar do lado seguro:

- **Nada aleatório compra-se com Créditos.** Baús, Síntese e Bunker usam só coisas ganhas jogando.
- **Chaves de Bunker, materiais e baús fechados ficam vinculados à conta** (não vão ao mercado). Se fossem vendáveis por Créditos, seria possível pagar por prêmios aleatórios.
- O mercado só vende **itens já prontos e visíveis**.
- Chat global: só para contas com idade verificada, ou não ter chat no lançamento.
- Alternativa: jogo **18+** com verificação de idade real (a lei não aceita só autodeclaração).

---

## 9. Tecnologia

| Parte | Escolha | Porquê |
|---|---|---|
| Front-end | **Vite + TypeScript** | Rápido, leve, fácil de publicar |
| Cena de batalha | **Phaser 3** | Motor 2D web, ótimo para pixel art e celular |
| Interface (menus) | HTML/CSS por cima do canvas | Texto nítido, acessível, fácil de fazer responsivo |
| PWA | Manifest + Service Worker | "Instalar" no celular, ícone no tela |
| Back-end | **Supabase** (Postgres + Auth + Edge Functions) | Contas, base de dados e lógica no servidor sem gerir servidores |
| Pagamentos | Mercado Pago ou Stripe (Pix + cartão) via webhook | Pix é essencial no Brasil |
| Hospedagem | Vercel (front) + Supabase (back) | Grátis no início |

### Como o servidor e o navegador ficam iguais (implementado na Fase 4)
- O combate avança sempre em **passos fixos de 100 ms** com **RNG com seed** → mesmo seed = mesma luta.
- O servidor guarda uma **janela**: estado no início + seed + ações feitas (com o instante e os números aleatórios usados).
- O navegador **reproduz a mesma janela** e mostra exatamente o que o servidor calcula; o servidor refaz a janela a cada pedido.
- Ações sem sorte (treinar, equipar, equipe) aparecem na hora e o servidor confirma; ações com sorte (síntese, desmontar, Bunker) **esperam o servidor**, que sorteia.
- Sem sinal de vida por 90 s → o resto do tempo conta como **offline** (sem passar chefes). A janela recomeça a cada 10 min.
- Contas: **convidado automático** (sem email), que pode ser guardado com email depois sem perder progresso.
- Tabelas com RLS: o jogador só **lê** o próprio save; só a Edge Function escreve. Tudo fica registado em `reward_log`.

### Regra de ouro: **o servidor manda**
Como os Créditos valem dinheiro, **tudo o que dá recompensa é calculado no servidor**: drops, síntese, bunker, progresso offline e mercado. O navegador só mostra a animação. Sem isto, haverá trapaça no 1º dia.

---

## 10. Roadmap

| Fase | Objetivo | Entregáveis |
|---|---|---|
| **0 — Fundação** (1 semana) | Projeto rodando | Repo, Vite+Phaser, layout mobile, dados base |
| **1 — Protótipo jogável** (2–3 sem) | Loop idle offline (local) | Combate auto, 5 heróis, zonas, drops, save local |
| **2 — Crafting** (2 sem) | Síntese e equipamento | Inventário, refinar, síntese com pity, equipar |
| **3 — Bunkers** (1–2 sem) | Masmorra diária | Bunker diário, chave, baús |
| **4 — Servidor** (3 sem) | Contas e anti-trapaça | Supabase, login, toda a lógica de recompensa no servidor, progresso offline |
| **5 — Monetização** (2–3 sem) | Créditos e mercado | Pix/cartão, Passe Iniciante, mercado com taxa, verificação de idade |
| **6 — Beta** (contínuo) | Polimento | Arte, som, balanceamento, eventos, PWA |

**MVP para testar com amigos = Fases 0–3** (tudo local, sem dinheiro). Só depois entrar em servidor e pagamentos.

---

## 10b. Progressão (save v3, dez/2026 — substituída em parte pela 10c)
- **Início:** a conta nova abre o **Baú do Sobrevivente**: 1 herói aleatório, Comum (75%) ou Incomum (25%), sem médicos.
- **14 heróis em 5 raridades:** 5 Comuns, 2 Incomuns (Zé, Duda), 3 Raros, 2 Épicos (zona 8+), 2 Lendários (Fênix, Coronel Vaz; zona 15+). Baú de herói: Comum 50 · Incomum 30 · Raro 15 · Épico 5 · Lendário 1.
- **Equipe:** 3 vagas; **5 a partir da zona 10**.
- **Baús de herói 🧑‍🚀:** prêmios de zona (3, 7, 11, 15, 20), chefes (2%), anômalos (1%), bônus das missões. Com vaga livre dão sempre herói novo; repetidos viram **🧩 fragmentos** (pedidos na promoção ★: 3×★ atual).
- **Receitas:** começa só com 4 básicas (Taco, Jaqueta Rasgada, Pulseira, Lanterna). As outras saem de **📜 baús de receitas** (zonas 2, 4, 6, 9, 13, 18; chefes 20%; anômalos 8%) e de baús do Bunker.
- **Ouro escasso:** 2/abate × zona; treinar custa 30×Nv^2,3. Treinar e criar disputam o mesmo ouro.
- **Dificuldade:** vida dos zumbis ×1,38 por zona; chefe ×3 vida.
- **Ritmo medido** (`scripts/simulate-progress.ts`, minutos ativos): zona 3 ≈ 15–55 · zona 10 ≈ 60–150 · zona 13 ≈ 130–850 · zona 15 ≈ 750–1200.

---

## 10c. Tiers e ritmo (save v4, dez/2026)
- **Tiers C → B → A → S → SS** (C/B nos baús iniciais; S a partir da zona 8; SS a partir da 15). Cada herói tem velocidade de ataque, crítico, esquiva e defesa próprios, **1 habilidade única** e passivas (C: 0 · B/A: 1 · S/SS: 2).
- **Curva alvo** (minutos de jogo ativo, perfil normal): zona 2 ≤ 6 · zona 5 ≤ 35 · zona 7: 20–60 · zona 10: 40–100 · zona 12: 80–200 · zona 15: 200–600. Começo rápido de propósito.
- **Simulador** (`src/sim/pacing.ts`, `npx tsx scripts/pacing.ts`): um bot joga 3 perfis de sorte (azarado só C, normal C/B/A, sortudo A/S/SS), mediana de 9 partidas. O teste `pacing.test.ts` falha se o jogo sair da curva. Azarado ≤ 1,8× o normal; sortudo no máximo 2,15× mais rápido, conferido em todas as zonas 5–15. Opção `evacuateAfterMin` para simular evacuações.
- **Ajustes de tier:** Seu Beto (torreta 6 s a cada 12 s, 0,5×) e Caio (320 vida, defesa 15, Muralha −30%) foram reduzidos para o sortudo não passar de 2×.
- **Balanço atual:** vida dos zumbis ×2 base e ×1,38 por zona (zonas 1–4 mais leves); ouro por abate ×1,15 por zona; baús de receitas também nas zonas 12, 14 e 16.
- **Telemetria:** o servidor regista cada zona nova (minutos ativos e de relógio, equipe) e cada sessão em `reward_log`. Views em `analytics`: `pacing_funnel`, `zone_times`, `sessions`, `stuck_now`. Painel “Ritmo do Bunker Idle” nos artefatos.

---

## 10d. Objetivo do jogo: Campanha (dez/2026) ✅
Decidido em 04/12: o jogo ganha uma meta clara, em 4 fases. Ordem: **1. Campanha** ✅ → **2. Álbum** ✅ → 3. Cidade → 4. Temporadas.

### Fase 1 — Campanha ✅
- **Meta:** chegar à Base Militar e derrotar o **Paciente Zero** (zona 30). Depois: modo infinito com medalhas.
- **6 capítulos de 5 zonas**, cada um com tema, história curta e chefe nomeado:
  1. O Despertar (1–5) · Açougueiro
  2. O Pântano Tóxico (6–10) · Rainha do Pântano
  3. Inverno Nuclear (11–15) · Colosso de Gelo
  4. A Cidade em Chamas (16–20) · Incinerador
  5. A Zona Sombria (21–25) · O Sem-Rosto
  6. A Base Militar (26–30) · Paciente Zero
- **Chefe de capítulo:** nome no combate; a partir da zona 15 tem ×1,3 vida e ×1,1 ataque (nas zonas 5 e 10 é comum: o perfil azarado travava ali).
- **Prêmio do capítulo** (só na 1ª vez): capítulos 1–2 dão ouro; 3+ dão ouro, baú de ouro e baú de receitas; o final dá também baú de herói.
- **Diários:** 1 por capítulo, achados limpando as 6 salas de um Bunker.
- **Interface:** apresentação na 1ª vez, mapa (toque no capítulo no topo da batalha), cena de capítulo vencido, tela de vitória.
- **Objetivos guiados** seguem até a zona 30 (evacuar, ★★, diários, +6, chefes dos capítulos 4–6).
- **Ritmo:** sem evacuar, o bot para na zona ~17 em 40 h; evacuando quando trava 1 h, vence a zona 30 em ~23 h ativas (+ offline).

### Fase 2 — Álbum ✅
- 4 coleções: **Heróis** (14), **Receitas** (20), **Chefes de capítulo** (6), **Diários** (6). Fica na aba Baús (resumo + "Ver coleção").
- 15 marcos com prêmio (baús de ferro/ouro, receitas, herói, ouro da zona), cada um uma vez.
- Completar as 4 coleções libera a **Dra. Aurora** (secreta, SS, engenheira): drone que acerta todos, ataques em cadeia, equipe toma −15%. Nunca sai de baús.
- Objetivo guiado "Pegue um prêmio do Álbum" logo depois de "Promova um herói ★".

### Próximas fases (ideias aprovadas)
- **3. Cidade:** a Base vira uma cidade em ruínas; prédios restaurados trazem sobreviventes e bônus (destino para ouro e materiais).
- **4. Temporadas:** ranking de 2–4 semanas com prêmios cosméticos (quando houver mais jogadores).

## 10e. Base que libera (save v5, dez/2026) ✅

Pedido: a progressão tinha de ser **conquistada**. Antes tudo vinha livre (sem limite de ouro, itens ou materiais) e a Base só dava bônus.

| Prédio | Libera | Trava por |
|---|---|---|
| 🏛️ QG (1–7) | até onde os outros prédios sobem | só sobe vencendo o **chefe de cada capítulo** (zonas 5, 10, 15…) |
| 🔨 Oficina (1–5) | fabricar até T1–T4 · **Fundir** no Nv2 · aprimorar até +2×Nv | QG |
| 🪖 Quartel (1–10) | vagas na equipe (3→5) · ★ máxima (Nv−1) | QG |
| 📦 Armazém (1–8) | ouro 25k×3ⁿ · 100×2ⁿ por material · 15+5n itens · 6+n h offline | QG |
| 📻 Rádio (0–10) | tipos de Bunker (Hospital Nv1, Laboratório Nv2, Central Nv3) | QG |
| 🔫 Arsenal / 🏥 Enfermaria | +4% ataque / vida por nível | QG |

- O que passa do Armazém **se perde**: o ouro, os materiais e os itens fracos sobrando, que viram ouro.
- Material dos prédios: o tier de 2 zonas atrás; os tiers acima também servem (1 por 1), para nunca travar.
- Cadeados 🔒 em todo lugar mostram o caminho, por exemplo "🔨 Oficina Nv3 · Precisa QG Nv3 — vença Rainha do Pântano (zona 10)".
- Os objetivos ensinam QG → Oficina → Quartel → Rádio → Armazém.
- Ritmo (simulador, 12h): normal z10 47min, z12 2,2h, z15 10,3h; azarado z15 8,1h; sortudo 6,2h. Alvos: z12 ≤4h, z15 ≤12h.
- O bônus de chefe de capítulo (+30% vida) agora começa na zona 20.
- Saves v5: todos recomeçaram do zero. Uma importação local zera a Base.
- Servidor v25.

## 11. Métricas para acompanhar
- Retenção D1 / D7 / D30
- Tempo até o 1º chefe e até o 1º Bunker
- Conversão do Passe Iniciante
- Volume e preço médio no mercado (inflação de Créditos)
- Capítulo de cada jogador e onde trava (chefes de capítulo)

## 12. Perguntas em aberto
- Nome final do jogo.
- Tema visual: pixel art como a referência?
- Lançar 18+ ou com regras para menores?
- Gacha de heróis: resolvido com baús de herói ganhos jogando (ver 10b).
