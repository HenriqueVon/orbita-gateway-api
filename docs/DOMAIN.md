# Domínio do Órbita Gateway API

Os conceitos e as regras de negócio deste serviço, em linguagem simples. A estrutura técnica está em [ARCHITECTURE.md](ARCHITECTURE.md); este arquivo trata de *o que o serviço significa*, não de como ele é construído.

Marque cada regra com o seu status para que ninguém trate um desejo como comportamento atual:

| Status | Significado |
|---|---|
| **Enforced** | O código ou o banco de dados rejeita violações. |
| **Stored only** | O dado existe, mas nada faz valer a regra ainda. |
| **Open** | Uma pergunta ainda não decidida. Não implemente um palpite: apresente opções. |

## 1. Finalidade

O Gateway de IA da plataforma Órbita: autentica o usuário de uma empresa cliente (tenant), roteia cada pedido para um entre dois modelos, aplica o orçamento mensal da equipe e audita o uso. Os dados de um tenant nunca aparecem para outro. O escopo de produto, as decisões e o que fica fora estão no repositório `orbita-product-docs`.

## 2. Conceitos

| Conceito | Significado | Módulo |
|---|---|---|
| Tenant | Uma empresa cliente. Tudo o que é dela fica isolado dos outros tenants. | `identity` |
| Usuário | Uma pessoa de um único tenant, com o `role` `MEMBER` ou `TENANT_ADMIN`. | `identity` |
| Equipe | Um grupo de usuários do mesmo tenant. O orçamento mensal será por equipe. | `identity` |
| Sessão | Um login. Termina no logout, no logout-all, no reuso de um refresh token já trocado ou quando expira. | `identity` |

## 3. Regras por módulo

### 3.1 Identidade

| Regra | Status | Onde é aplicada |
|---|---|---|
| Um usuário pertence a um único tenant; o e-mail é único em todo o Gateway | Enforced | `users.tenant_id` e unique em `users.email` |
| Um usuário só participa de equipes do próprio tenant | Enforced | Chaves estrangeiras compostas de `team_members` |
| Senha errada e e-mail desconhecido recebem a mesma resposta, no mesmo tempo | Enforced | `LoginIdentityUseCase` |
| Cinco logins com falha para um e-mail em 15 minutos bloqueiam esse e-mail até o fim da janela | Enforced | `LoginIdentityUseCase`, `rate_limit_counters` |
| Reusar um refresh token já trocado encerra a sessão inteira | Enforced | `SessionService` |
| O logout encerra a sessão mesmo com um refresh token já trocado | Enforced | `LogoutIdentityUseCase` |
| Uma sessão revogada deixa de valer na hora, mesmo com um token de acesso ainda não expirado | Enforced | `authenticateMiddleware` |
| Só `TENANT_ADMIN` lê a auditoria, e só a do próprio tenant | Stored only | `users.role`; a auditoria chega na fatia S4 |

## 4. Perguntas em aberto

- [ ] 
