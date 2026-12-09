# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + Tailwind CSS + TypeScript (PWA mobile-first) + Capacitor (build Android opcional) + API HTTP em Hono na Cloudflare Workers (deploy unificado com Workers Static Assets + Cron Triggers) + Supabase (Postgres com RLS por **Espaço do Casal** e Auth com cadastro aberto; trava opcional `ALLOWED_EMAILS` no self-hosting) + Open Finance Brasil via **Meu Pluggy (`meu.pluggy.ai` / `https://api.pluggy.ai`)**. Ver detalhes em `docs/arquitetura-e-stack.md`.

## Users

**Pessoas e casais no Brasil** (versão hospedada com cadastro aberto ou instância própria via self-hosting) que acompanham de forma simples, automatizada e transparente pelo celular (mobile-first) quanto entra, quanto gastam por pessoa e, quando quiserem, como casal por categoria e quanto sobra no fim do mês.

## Product Purpose

Aplicativo open-source de gestão financeira pessoal e do casal com minimalismo brasileiro: preserva a clareza imediata do **Tubo de Sobra** e a companhia silenciosa do **Dindin Bot**, adicionando a **Visão de Casal** opcional (`Casal | Eu | Parceiro(a)`) e sincronização automática de contas e cartões via **Meu Pluggy (`meu.pluggy.ai` / Open Finance Brasil)** como fonte primária, complementada por lançamento manual rápido quando necessário.

## Positioning

Combina automação bancária direta pelo Open Finance com registro manual sem atrito para celular, sustentado por uma identidade brasileira leve e criativa baseada no duplo sentido de **dindin** (o doce gelado popular no Brasil e o apelido para dinheiro), pelo **Dindin Bot** como assinatura visual silenciosa e pelo **Tubo de Sobra** como leitura imediata do mês do casal.

## Operating Context

Uso cotidiano mobile-first (`390×844`, modos claro e escuro) com cadastro público na versão hospedada (ou acesso fechado opcional em instâncias self-hosted). Superfícies principais:
- Página inicial (`01 · Página Inicial` Claro/Escuro) — apresentação do dindin, prévia do Tubo de Sobra, CTA de acesso (`Entrar no dindin`) e exploração isolada com exemplo (`Ver painel com exemplo`).
- Acesso (`05 · Login` Claro/Escuro) — cadastro, E-mail + senha, Google OAuth e recuperação de senha; em instâncias com modo privado, só login e selo `Acesso privado`.
- Painel do mês (`02 · Painel do Mês`) — seletor de **Escopo de Visualização** (`Casal | Meu | Parceiro(a)`), sobra do mês, **Tubo de Sobra** segmentado, totais, ranking por categoria e preview das faturas.
- Lançamento rápido (`03 · Lançar Gasto`) — lançamento manual complementar (Gasto/Ganho, teclado numérico tátil, prévia instantânea da sobra, grade 3×2 de categorias, Fixo e Cartão).
- Renda, fechamento e conexões (`04 · Ganho & Fechamento`) — fontes de renda mensal, métricas de fechamento, faturas destrinchadas, últimos lançamentos (com controle de `is_ignored` e edição manual preservada), gestão de categorias/cartões, **Conexões Open Finance (Meu Pluggy)** e **Regras de Categorização**.

## Capabilities and Constraints

- Fluxos essenciais ativos: acesso (cadastro aberto ou modo privado opcional) e **Visão de Casal** (`UC-12`), conexão e sincronização automática via **Meu Pluggy** (`UC-13`), exploração em **Modo Exemplo** (`UC-02`), ganho mensal e fontes (`UC-03`), lançamentos manuais complementares (`UC-04`, `UC-05`), painel e categorias (`UC-06`, `UC-07`), fechamento e gestão de lançamentos (`UC-08`), alternância de competências (`UC-09`), personalização de tema e sabor do mascote (`UC-10`) e recorrências + fatura destrinchada (`UC-11`).
- **Escopo explicitamente arquivado / removido:** monetização comercial, escada de planos pagos, Mercado Pago e Google Play Billing seguem **fora do escopo ativo**: a versão hospedada é gratuita (ver ADR-0004) (`docs/planos-e-monetizacao.md` permanece apenas como referência histórica).
- Papel do mascote (**Dindin Bot**): bot contemporâneo com silhueta alongada de saquinho de dindin, boca franzida apertada em três dobras e base curvada (10 sabores oficiais), atuando estritamente como identidade visual silenciosa — sem falas ou coaching conversacional.
- Design System consolidado em `DESIGN.md` (*Gelado Fosco* claro + *Companion Noturno* escuro).

## Brand Commitments

- Nome: **dindin** (sempre em minúsculo no wordmark).
- Conceito de marca: explorar de forma criativa o duplo sentido brasileiro de "dindin" (doce gelado + apelido para dinheiro) com leveza e privacidade.
- Restrições visuais confirmadas: abordagem minimalista, elevação única sem cartões fantasma (*Single-Elevation Rule*), mascote estilo bot apenas como identidade visual silenciosa e sobra livre reservada exclusivamente ao verde Limão.

## Evidence on Hand

Documentação funcional (`docs/`), vocabulário canônico (`GLOSSARY.md`), ADRs (`docs/adr/0001` a `0004`), guia de deploy (self-hosting) (`docs/deploy-privado-cloudflare-supabase.md`), sistema de design completo (`DESIGN.md` + `.impeccable/design.json`) e suíte de testes TDD nas seams HTTP e React.

## Product Principles

- Captura sem atrito: sincronização automática via Open Finance como caminho principal e lançamento manual ultra-rápido como complemento.
- Clareza imediata do fechamento do casal: enxergar em um olhar o que entrou, quanto foi gasto por categoria e quanto sobra para o casal ou individualmente.
- Anti-dupla-contagem rigorosa: transferências entre contas do casal e pagamentos de fatura são ignorados (`is_ignored`), e ajustes manuais (`manual_override`) nunca são sobrescritos por novas sincronizações.
- Minimalismo com personalidade brasileira e privacidade real: isolamento por RLS entre usuários, modo privado opcional (Supabase Auth + `ALLOWED_EMAILS`) para self-hosting, sem ruído visual nem exposição de segredos no cliente.
