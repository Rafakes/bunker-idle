# 🧟 Bunker Idle

Jogo **idle de sobrevivência** para navegador (celular e PC). Heróis com profissões lutam sozinhos contra zumbis mágicos, coletam materiais, sintetizam itens aleatórios e exploram Bunkers diários.

📄 **Plano completo:** [docs/PLANO.md](docs/PLANO.md)

## Rodar localmente

```bash
npm install
npm run dev      # abre em http://localhost:5173 (e na rede local, para testar no celular)
npm test         # testes da lógica do jogo
npm run build    # build de produção em dist/
```

## Estrutura

```
src/
  data/    → definições: heróis, zumbis, materiais, balanceamento (BALANCE)
  core/    → lógica pura (drops, síntese, bunker, progresso offline) — vai migrar para o servidor
  game/    → cena Phaser (só visual)
  ui/      → painéis HTML (heróis, materiais, síntese, bunker)
docs/      → plano do jogo
```

## Regra de ouro
Tudo o que dá recompensa fica em `src/core/` como funções puras com RNG com seed, para depois rodar **no servidor** (Fase 4). O navegador só mostra.

## Estado
Fase 0 — Fundação ✅ · Ver o progresso nos [Milestones](../../milestones) e [Issues](../../issues).
