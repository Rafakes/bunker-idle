# 🧟 Bunker Idle

Jogo **idle de sobrevivência** para navegador (celular e PC). Heróis com profissões lutam sozinhos contra zumbis mágicos, coletam materiais, sintetizam itens aleatórios e exploram Bunkers diários.

📄 **Plano completo:** [docs/PLANO.md](docs/PLANO.md)

## Rodar localmente

```bash
npm install
npm run dev      # abre em http://localhost:5173 (e na rede local, para testar no celular)
npm test         # testes da lógica do jogo
npm run build    # build de produção em dist/
npx tsx scripts/simulate-keys.ts   # quantas Chaves de Bunker caem por semana
```

## Estrutura

```
src/
  data/    → definições: heróis, zumbis, materiais, balanceamento (BALANCE)
  core/    → lógica pura (combate, drops, síntese, bunker, ações, sessão) — corre no navegador E no servidor
  server/  → lógica do servidor (janela, offline, validação)
  net/     → ligação ao Supabase (login, chamadas)
  game/    → cena Phaser (só visual) e controlador (online/local)
  ui/      → painéis HTML (heróis, materiais, síntese, bunker)
docs/      → plano do jogo
```

## Servidor (Supabase)
- `supabase/migrations/` — tabelas (`saves`, `reward_log`) com RLS
- `supabase/functions/game/` — Edge Function; `logic.js` é gerado com `npm run build:server` a partir de `src/server/handler.ts`
- Depois de mudar a lógica do jogo: `npm run build:server` e fazer deploy da função `game`

## Regra de ouro
Tudo o que dá recompensa fica em `src/core/` como funções puras com RNG com seed, para depois rodar **no servidor** (Fase 4). O navegador só mostra.

## Estado
Fases 0–4 ✅ (fundação, combate, crafting, bunkers, arte, PWA, servidor) · Ver o progresso nos [Milestones](../../milestones) e [Issues](../../issues).
