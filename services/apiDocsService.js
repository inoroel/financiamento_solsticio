// Catálogo estruturado da API pública servido apenas a usuários autorizados na aba 'api'

const DEFAULT_BASE_URL = 'https://financiamentosolsticio.vercel.app';

function normalizeBaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return DEFAULT_BASE_URL;
  }
  return rawUrl.trim().replace(/\/+$/, '');
}

/**
 * Retorna a especificação completa da API pública para construção de frontends
 * (página de doação, placar de metas, mural de doadores, ranking de tickets e recompensas).
 * @param {string} [baseUrl]
 * @returns {Object}
 */
function getPublicApiDocs(baseUrl) {
  const resolvedBaseUrl = normalizeBaseUrl(baseUrl);

  return {
    meta: {
      title: 'API Pública — Financiamento Solstício',
      version: '2.0',
      baseUrl: resolvedBaseUrl,
      generatedAt: new Date().toISOString(),
      summary:
        'Especificação oficial para o frontend público (página principal, placar de metas em tempo real, checkout multi-meios, mural de doadores e ranking de tickets). Todas as respostas usam JSON UTF-8; CORS exige origem liberada em ALLOWED_ORIGINS.'
    },
    highlights: [
      {
        title: 'Autenticação',
        value: 'Rotas públicas sem token',
        description:
          'Nenhuma rota pública desta aba exige API key ou JWT. Envie Content-Type: application/json nos POSTs e garanta que o domínio do site esteja em ALLOWED_ORIGINS.'
      },
      {
        title: 'Tempo real (Metas)',
        value: 'Cache-Control: no-store',
        description:
          'Todos os endpoints /api/metas* retornam cálculo atualizado direto das transações confirmadas (sem cache). Polling recomendado na página principal: 15s a 30s.'
      },
      {
        title: 'Rate Limits',
        value: '10 cobranças / 15 min',
        description:
          'Consultas (GET metas / status): 30 req/min por IP. Criação e confirmação (POST gerar-pagamento / Stellar): 10 req a cada 15 min por IP. Webhooks: 100 req/min.'
      },
      {
        title: 'Meios de pagamento',
        value: 'PIX · Crédito · Débito · Stellar',
        description:
          'PIX e-Rede, Crédito (1x–12x), Débito (3DS obrigatório em pop-up) e Cripto na rede Stellar (USDC ou XLM com detecção por memo ou hash).'
      }
    ],
    importantNotes: [
      {
        level: 'info',
        title: 'Vínculo automático à meta principal',
        text: 'Se meta_slug e cid forem omitidos em POST /api/gerar-pagamento, o backend vincula automaticamente a doação à meta ativa marcada como destaque (ou a primeira ativa por ordem).'
      },
      {
        level: 'warning',
        title: 'Cartões internacionais (e-Rede)',
        text: 'A receptibilidade para cartões internacionais contempla apenas a modalidade crédito à vista (1x). Tentativas no débito ou parcelado com BIN internacional são recusadas pela Rede (código 124 / N99).'
      },
      {
        level: 'warning',
        title: 'Autenticação 3DS sempre em pop-up (nunca iframe)',
        text: 'Quando POST /api/gerar-pagamento retornar requires3DS: true e threeDSecureUrl, abra a URL com window.open(..., "width=500,height=600"). O retorno dispara postMessage({ type: "rede-3ds-return", status: "success" | "failure" }) e o status oficial deve ser confirmado via polling em GET /api/cobranca/txid/:txid.'
      },
      {
        level: 'info',
        title: 'Privacidade e PCI-DSS no frontend',
        text: 'Nunca salve número do cartão (PAN) ou CVV em localStorage, sessionStorage, cookies ou logs. Limpe os campos sensíveis imediatamente após enviar POST /api/gerar-pagamento.'
      },
      {
        level: 'info',
        title: 'Liberação de CORS em produção',
        text: 'Em produção, apenas origens listadas na variável ALLOWED_ORIGINS (ex: https://financiamentosolsticio.com) podem consumir a API pelo navegador.'
      }
    ],
    categories: [
      { id: 'all', label: 'Todos' },
      { id: 'metas', label: 'Metas & Placar' },
      { id: 'pagamentos', label: 'Doação & Pagamentos' },
      { id: 'status', label: 'Status & Confirmação' },
      { id: 'doadores', label: 'Doadores & Tickets' },
      { id: 'recompensas', label: 'Recompensas & Tiers' },
      { id: 'sistema', label: 'Sistema' }
    ],
    recipes: [
      {
        id: 'recipe-placar-metas',
        title: '1. Placar da Meta & Barra de Progresso em Tempo Real',
        summary: 'Monte o termômetro principal, sub-metas e atualização automática sem cache.',
        steps: [
          'Busque GET /api/metas (ou GET /api/metas?destaque=true para pegar apenas a meta principal).',
          'Use resumo.meta_principal (ou metas[i]) para renderizar valor_arrecadado, valor_meta, valor_faltante, percentual_barra (0–100) e percentual (pode passar de 100%).',
          'Exiba total_doacoes e total_doadores ao lado do placar, ou use resumo.total_arrecadado_geral para o total global confirmado.',
          'Para página dedicada de uma campanha/meta, consulte GET /api/metas/:slug e atualize em intervalo de 15–30s com cache: "no-store".'
        ],
        codeLabel: 'Exemplo JS (React / Vanilla)',
        code: `async function carregarPlacarMeta(slug = null) {
  const url = slug
    ? '${resolvedBaseUrl}/api/metas/' + encodeURIComponent(slug)
    : '${resolvedBaseUrl}/api/metas';

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('Falha ao carregar metas');
  const json = await res.json();

  const meta = slug ? json.meta : json.resumo.meta_principal;
  if (!meta) return null;

  return {
    titulo: meta.titulo,
    arrecadado: meta.valor_arrecadado,
    objetivo: meta.valor_meta,
    faltante: meta.valor_faltante,
    barraPct: meta.percentual_barra,
    percentualReal: meta.percentual,
    atingida: meta.atingida,
    doacoes: meta.total_doacoes,
    doadores: meta.total_doadores
  };
}`
      },
      {
        id: 'recipe-checkout-3ds',
        title: '2. Checkout Completo (PIX, Cartão + 3DS Pop-up e Cripto Stellar)',
        summary: 'Crie cobranças e trate confirmação automática de PIX, janela 3DS e carteira Stellar.',
        steps: [
          'Envie POST /api/gerar-pagamento com tipo_pagamento, valor (opcional para CRIPTO), meta_slug (opcional) e doador.',
          'PIX: exiba response.qrCodeImage (base64 PNG) e response.brCode (copia e cola), iniciando polling a cada 4s em GET /api/cobranca/txid/:txid até status === "CONFIRMADA".',
          'CARTÃO (CREDITO / DEBITO): envie também cartao e threeDSecure (device + billing). Se vier requires3DS: true, abra threeDSecureUrl via window.open(..., "3ds", "width=500,height=600"), escute postMessage("rede-3ds-return") e consulte GET /api/cobranca/txid/:txid ao finalizar/fechar o pop-up.',
          'CRIPTO (Stellar): exiba recipient_address, memo (obrigatório), qr_code e stellar_uri; faça polling em GET /api/cobranca/txid/:txid ou dispare POST /api/check-payment-by-memo ao usuário clicar em "Já paguei".'
        ],
        codeLabel: 'Exemplo JS (3DS Pop-up + Polling)',
        code: `async function iniciarDoacao(payload) {
  const res = await fetch('${resolvedBaseUrl}/api/gerar-pagamento', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Erro ao gerar pagamento');
  }

  if (data.requires3DS && data.threeDSecureUrl) {
    const popup = window.open(
      data.threeDSecureUrl,
      '3DS_Authentication',
      'width=500,height=600,scrollbars=yes,resizable=yes'
    );
    window.addEventListener('message', (event) => {
      if (event.data?.type === 'rede-3ds-return') {
        consultarStatusTxid(data.txid);
      }
    }, { once: true });

    const watcher = setInterval(() => {
      if (!popup || popup.closed) {
        clearInterval(watcher);
        consultarStatusTxid(data.txid);
      }
    }, 1000);
  }

  return data;
}

async function consultarStatusTxid(txid) {
  const res = await fetch('${resolvedBaseUrl}/api/cobranca/txid/' + encodeURIComponent(txid), {
    cache: 'no-store'
  });
  return res.json(); // status: AGUARDANDO | PENDENTE_3DS | CONFIRMADA | NEGADA | ESTORNADA
}`
      },
      {
        id: 'recipe-mural-tickets',
        title: '3. Mural de Doadores, Mensagens e Ranking de Tickets',
        summary: 'Combine doadores identificados por meta, mensagens de apoio e contagem de tickets (R$ 50/ticket).',
        steps: [
          'Para o mural de uma meta específica (com mensagem de apoio, total doado e quantidade de doações), use GET /api/metas/:slug/doadores.',
          'Para uma lista cronológica geral de apoiadores públicos (somente nome e data), use GET /api/doadores.',
          'Para exibir o ranking de tickets de sorteio (1 ticket a cada R$ 50 acumulados em transações confirmadas), use GET /api/doadores/tickets.',
          'Dados sensíveis como WhatsApp nunca são expostos em rotas públicas.'
        ],
        codeLabel: 'Exemplo JS (Mural + Ranking)',
        code: `async function carregarComunidade(slug) {
  const [muralRes, ticketsRes, tiersRes] = await Promise.all([
    fetch('${resolvedBaseUrl}/api/metas/' + encodeURIComponent(slug) + '/doadores?page=1&limit=20', { cache: 'no-store' }),
    fetch('${resolvedBaseUrl}/api/doadores/tickets?page=1&limit=20', { cache: 'no-store' }),
    fetch('${resolvedBaseUrl}/api/rewards/tiers')
  ]);

  const mural = await muralRes.json();
  const tickets = await ticketsRes.json();
  const tiers = await tiersRes.json();

  return {
    doadoresDaMeta: mural.doadores || [],
    rankingTickets: tickets.data || [],
    faixasRecompensa: tiers.tiers || {}
  };
}`
      }
    ],
    endpoints: [
      {
        id: 'get-metas',
        category: 'metas',
        method: 'GET',
        path: '/api/metas',
        title: 'Listar metas ativas e placar geral',
        summary: 'Retorna todas as metas ativas com arrecadação calculada em tempo real e resumo consolidado.',
        description:
          'Ideal para o cabeçalho/placar da página inicial e seletor de campanhas. Soma valor_inicial + transações CONFIRMADA vinculadas ao slug/campanha_id dentro do período configurado.',
        auth: 'Público',
        rateLimit: '30 req / min por IP',
        cachePolicy: 'no-store',
        tryIt: {
          enabled: true,
          pathParams: [],
          queryParams: [
            { name: 'campanha_id', placeholder: 'Ex: solsticio-2026', description: 'Filtra por slug ou campanha_id' },
            { name: 'destaque', placeholder: 'true ou false', description: 'Retorna somente a meta em destaque' }
          ]
        },
        params: [
          {
            name: 'campanha_id',
            location: 'query',
            type: 'string',
            required: false,
            description: 'Filtra metas cujo slug ou campanha_id corresponda ao valor informado.'
          },
          {
            name: 'destaque',
            location: 'query',
            type: 'boolean',
            required: false,
            description: 'Use true ou 1 para retornar apenas a meta principal marcada como destaque.'
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              timestamp: '2026-12-03T19:50:00.000Z',
              resumo: {
                total_arrecadado_geral: 18450.0,
                total_doacoes_geral: 142,
                total_metas_ativas: 2,
                meta_principal: {
                  id: 1,
                  slug: 'palco-principal',
                  titulo: 'Palco Principal Solstício 33',
                  descricao: 'Estrutura de som, iluminação e cobertura.',
                  valor_meta: 30000.0,
                  valor_inicial: 2500.0,
                  valor_arrecadado_online: 15950.0,
                  valor_arrecadado: 18450.0,
                  valor_faltante: 11550.0,
                  percentual: 61.5,
                  percentual_barra: 61.5,
                  atingida: false,
                  total_doacoes: 142,
                  total_doadores: 118,
                  campanha_id: 'palco-principal',
                  data_inicio: '2026-11-01',
                  data_fim: '2026-12-20',
                  ordem: 1,
                  destaque: true,
                  ativa: true,
                  criado_em: '2026-11-19T17:00:00.000Z',
                  atualizado_em: '2026-12-03T19:00:00.000Z'
                }
              },
              metas: []
            }
          }
        ]
      },
      {
        id: 'get-meta-slug',
        category: 'metas',
        method: 'GET',
        path: '/api/metas/:slug',
        title: 'Consultar meta específica por slug',
        summary: 'Retorna os dados e o progresso em tempo real de uma única meta ativa.',
        description:
          'Útil para páginas dedicadas de uma meta ou widget embarcado focado em um único objetivo de arrecadação.',
        auth: 'Público',
        rateLimit: '30 req / min por IP',
        cachePolicy: 'no-store',
        tryIt: {
          enabled: true,
          pathParams: [
            { name: 'slug', defaultValue: 'teste-01', placeholder: 'slug-da-meta', description: 'Slug da meta ativa' }
          ],
          queryParams: []
        },
        params: [
          {
            name: 'slug',
            location: 'path',
            type: 'string',
            required: true,
            description: 'Slug identificador da meta ativa (letras minúsculas, números, hífen ou underscore).'
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              timestamp: '2026-12-03T19:50:00.000Z',
              meta: {
                id: 1,
                slug: 'palco-principal',
                titulo: 'Palco Principal Solstício 33',
                descricao: 'Estrutura de som, iluminação e cobertura.',
                valor_meta: 30000.0,
                valor_inicial: 2500.0,
                valor_arrecadado_online: 15950.0,
                valor_arrecadado: 18450.0,
                valor_faltante: 11550.0,
                percentual: 61.5,
                percentual_barra: 61.5,
                atingida: false,
                total_doacoes: 142,
                total_doadores: 118,
                campanha_id: 'palco-principal',
                data_inicio: '2026-11-01',
                data_fim: '2026-12-20',
                ordem: 1,
                destaque: true,
                ativa: true
              }
            }
          },
          {
            status: 404,
            label: '404 Not Found',
            body: {
              success: false,
              error: 'Meta não encontrada.'
            }
          }
        ]
      },
      {
        id: 'get-meta-doadores',
        category: 'metas',
        method: 'GET',
        path: '/api/metas/:slug/doadores',
        title: 'Listar doadores confirmados de uma meta',
        summary: 'Mural público de apoiadores identificados (não anônimos) com mensagem e total doado na meta.',
        description:
          'Agrupa por doador apenas transações CONFIRMADA dentro da janela de datas da meta. Doadores anônimos e dados de WhatsApp são omitidos automaticamente.',
        auth: 'Público',
        rateLimit: '30 req / min por IP',
        cachePolicy: 'no-store',
        tryIt: {
          enabled: true,
          pathParams: [
            { name: 'slug', defaultValue: 'teste-01', placeholder: 'slug-da-meta', description: 'Slug da meta ativa' }
          ],
          queryParams: [
            { name: 'page', defaultValue: '1', placeholder: '1', description: 'Número da página (>= 1)' },
            { name: 'limit', defaultValue: '20', placeholder: '50', description: 'Itens por página (1 a 100)' }
          ]
        },
        params: [
          {
            name: 'slug',
            location: 'path',
            type: 'string',
            required: true,
            description: 'Slug da meta ativa.'
          },
          {
            name: 'page',
            location: 'query',
            type: 'integer',
            required: false,
            description: 'Página da listagem (padrão: 1).'
          },
          {
            name: 'limit',
            location: 'query',
            type: 'integer',
            required: false,
            description: 'Quantidade de registros por página (1 a 100, padrão: 50).'
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              timestamp: '2026-12-03T19:50:00.000Z',
              meta: {
                id: 1,
                slug: 'palco-principal',
                titulo: 'Palco Principal Solstício 33'
              },
              doadores: [
                {
                  nome: 'Maria Silva',
                  mensagem: 'Nos vemos no Solstício!',
                  total_doado: 150.0,
                  total_doacoes: 2,
                  ultima_doacao_em: '2026-12-03T18:10:00.000Z'
                }
              ]
            }
          },
          {
            status: 404,
            label: '404 Not Found',
            body: {
              success: false,
              error: 'Meta não encontrada.'
            }
          }
        ]
      },
      {
        id: 'post-gerar-pagamento',
        category: 'pagamentos',
        method: 'POST',
        path: '/api/gerar-pagamento',
        title: 'Criar cobrança / doação (PIX, Cartão ou Cripto)',
        summary: 'Endpoint principal de checkout. Cria cobrança na e-Rede ou Stellar e vincula à meta informada ou principal.',
        description:
          'Aceita PIX, CREDITO (1–12 parcelas), DEBITO (3DS obrigatório) e CRIPTO (USDC/XLM na Stellar). Quando doador.anonimo=false, nome e whatsapp (10–15 dígitos) são obrigatórios.',
        auth: 'Público',
        rateLimit: '10 req / 15 min por IP',
        cachePolicy: 'Sem cache (POST)',
        tryIt: { enabled: false },
        params: [
          {
            name: 'tipo_pagamento',
            location: 'body',
            type: 'string',
            required: true,
            description: 'Meio de pagamento: "PIX", "CREDITO", "DEBITO" ou "CRIPTO".'
          },
          {
            name: 'valor',
            location: 'body',
            type: 'number',
            required: false,
            description: 'Valor em BRL entre 0.01 e 100000. Obrigatório para PIX, CREDITO e DEBITO; opcional para CRIPTO (lido da blockchain na confirmação).'
          },
          {
            name: 'meta_slug',
            location: 'body',
            type: 'string',
            required: false,
            description: 'Slug da meta (aceita também metaSlug ou cid). Se omitido, usa automaticamente a meta principal ativa.'
          },
          {
            name: 'doador',
            location: 'body',
            type: 'object',
            required: false,
            description: '{ anonimo: true } ou { anonimo: false, nome: string, whatsapp: string (10-15 dígitos), mensagem?: string }.'
          },
          {
            name: 'cartao',
            location: 'body',
            type: 'object',
            required: false,
            description: 'Obrigatório para CREDITO/DEBITO: { cardNumber, cardholderName, expirationMonth, expirationYear, securityCode, email, bandeira?: "visa"|"mastercard"|"elo" } ou { token, bandeira? }.'
          },
          {
            name: 'parcelas',
            location: 'body',
            type: 'integer',
            required: false,
            description: 'Apenas para CREDITO: de 1 a 12 (padrão: 1). Cartões internacionais aceitam apenas 1 (à vista).'
          },
          {
            name: 'threeDSecure',
            location: 'body',
            type: 'object',
            required: false,
            description: 'Recomendado em CREDITO e obrigatório em DEBITO: { userAgent, device: { colorDepth, deviceType3ds, javaEnabled, language, screenHeight, screenWidth, timeZoneOffset }, billing?: { address, city, state, postalcode, country, emailAddress, phoneNumber } }.'
          },
          {
            name: 'currency',
            location: 'body',
            type: 'string',
            required: false,
            description: 'Apenas para CRIPTO: "USDC" (padrão) ou "XLM".'
          }
        ],
        requestVariants: [
          {
            id: 'pix',
            label: 'PIX (e-Rede)',
            note: 'Retorna brCode (copia e cola) e qrCodeImage (PNG em base64) com expiração de 3600s.',
            body: {
              tipo_pagamento: 'PIX',
              valor: 50.0,
              meta_slug: 'palco-principal',
              doador: {
                anonimo: false,
                nome: 'Maria Silva',
                whatsapp: '11999998888',
                mensagem: 'Apoio ao festival!'
              }
            }
          },
          {
            id: 'credito',
            label: 'Cartão de Crédito',
            note: 'Parcelas de 1 a 12. Atenção: cartões internacionais aceitam apenas parcelas: 1 (crédito à vista).',
            body: {
              tipo_pagamento: 'CREDITO',
              valor: 100.0,
              parcelas: 1,
              meta_slug: 'palco-principal',
              doador: {
                anonimo: false,
                nome: 'Maria Silva',
                whatsapp: '11999998888'
              },
              cartao: {
                cardNumber: '4000000000000000',
                cardholderName: 'MARIA SILVA',
                expirationMonth: 12,
                expirationYear: 2030,
                securityCode: '123',
                email: 'maria@exemplo.com',
                bandeira: 'visa'
              },
              threeDSecure: {
                userAgent: 'Mozilla/5.0 ...',
                device: {
                  colorDepth: 24,
                  deviceType3ds: 'BROWSER',
                  javaEnabled: false,
                  language: 'pt',
                  screenHeight: 1080,
                  screenWidth: 1920,
                  timeZoneOffset: '3'
                },
                billing: {
                  address: 'Rua Exemplo 100',
                  city: 'São Paulo',
                  state: 'SP',
                  postalcode: '01000-000',
                  country: 'Brasil',
                  emailAddress: 'maria@exemplo.com',
                  phoneNumber: '11999998888'
                }
              }
            }
          },
          {
            id: 'debito',
            label: 'Cartão de Débito (3DS)',
            note: 'Exige cartão com função débito nacional + autenticação 3DS (retorna requires3DS: true e threeDSecureUrl para abrir em pop-up).',
            body: {
              tipo_pagamento: 'DEBITO',
              valor: 50.0,
              meta_slug: 'palco-principal',
              doador: {
                anonimo: false,
                nome: 'João Souza',
                whatsapp: '21999997777'
              },
              cartao: {
                cardNumber: '4000000000000000',
                cardholderName: 'JOAO SOUZA',
                expirationMonth: 8,
                expirationYear: 2031,
                securityCode: '456',
                email: 'joao@exemplo.com'
              },
              threeDSecure: {
                userAgent: 'Mozilla/5.0 ...',
                device: {
                  colorDepth: 24,
                  deviceType3ds: 'BROWSER',
                  javaEnabled: false,
                  language: 'pt',
                  screenHeight: 1080,
                  screenWidth: 1920,
                  timeZoneOffset: '3'
                },
                billing: {
                  address: 'Av Brasil 500',
                  city: 'Rio de Janeiro',
                  state: 'RJ',
                  postalcode: '20040-002',
                  country: 'Brasil',
                  emailAddress: 'joao@exemplo.com',
                  phoneNumber: '21999997777'
                }
              }
            }
          },
          {
            id: 'cripto',
            label: 'Cripto Stellar (USDC / XLM)',
            note: 'O campo valor é opcional (calculado pela blockchain ao confirmar). O pagamento deve incluir o memo retornado.',
            body: {
              tipo_pagamento: 'CRIPTO',
              currency: 'USDC',
              valor: 25.0,
              meta_slug: 'palco-principal',
              doador: {
                anonimo: true
              }
            }
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK (PIX)',
            body: {
              success: true,
              txid: 'solsticiocampanhapa1234567',
              rede_tid: '10472612031200000001',
              provider_tid: '10472612031200000001',
              tipo_pagamento: 'PIX',
              valor: 50.0,
              status: 'AGUARDANDO',
              meta_slug: 'palco-principal',
              cid: 'palco-principal',
              brCode: '00020101021226...',
              qrCodeImage: 'data:image/png;base64,...',
              expiracao: 3600,
              mensagem: 'Quase lá! Escaneie o QR Code com o app do seu banco ou copie o código Pix para concluir sua doação...'
            }
          },
          {
            status: 200,
            label: '200 OK (Cartão c/ 3DS)',
            body: {
              success: true,
              txid: 'solsticiocampanhapa1234568',
              rede_tid: null,
              provider_tid: null,
              tipo_pagamento: 'DEBITO',
              valor: 50.0,
              status: 'PENDENTE_3DS',
              meta_slug: 'palco-principal',
              cid: 'palco-principal',
              requires3DS: true,
              threeDSecureUrl: 'https://api.userede.com.br/erede/redirect/auth?token=...',
              threeDSecureDisplayMode: 'popup',
              mensagem: 'Falta só um passo: confirme a doação na janela de segurança do seu banco que vai abrir...',
              autorizacao: {
                codigo: null,
                status: 'PENDENTE_3DS',
                bandeira: 'visa'
              }
            }
          },
          {
            status: 200,
            label: '200 OK (Cartão Autorizado)',
            body: {
              success: true,
              txid: 'solsticiocampanhapa1234569',
              rede_tid: '10472612031200000002',
              provider_tid: '10472612031200000002',
              tipo_pagamento: 'CREDITO',
              valor: 100.0,
              status: 'CONFIRMADA',
              meta_slug: 'palco-principal',
              cid: 'palco-principal',
              parcelas: 1,
              autorizacao: {
                codigo: '123456',
                status: 'AUTORIZADA',
                bandeira: 'visa'
              },
              mensagem: 'Doação confirmada! Muito obrigado por apoiar o festival. 💚'
            }
          },
          {
            status: 200,
            label: '200 OK (Cripto Stellar)',
            body: {
              success: true,
              txid: 'solsticiocampanhapa1234570',
              tipo_pagamento: 'CRIPTO',
              valor: 25.0,
              status: 'AGUARDANDO',
              meta_slug: 'palco-principal',
              recipient_address: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
              memo: 'solsticiocampanhapa1234570',
              currency: 'USDC',
              network: 'PUBLIC',
              horizon_url: 'https://horizon.stellar.org',
              stellar_uri: 'web+stellar:pay?destination=...&memo=solsticiocampanhapa1234570&memo_type=MEMO_TEXT',
              qr_code: 'data:image/png;base64,...',
              qr_code_address: 'data:image/png;base64,...',
              qr_code_memo: 'data:image/png;base64,...',
              mensagem: 'Tudo pronto! Envie sua doação em USDC para o endereço indicado, usando exatamente o memo informado...'
            }
          },
          {
            status: 400,
            label: '400 Validation Error',
            body: {
              error: 'Para doações identificadas, o nome é obrigatório e deve conter apenas letras, números e espaços.'
            }
          }
        ]
      },
      {
        id: 'get-cobranca-txid',
        category: 'status',
        method: 'GET',
        path: '/api/cobranca/txid/:txid',
        title: 'Consultar status da cobrança por TXID',
        summary: 'Endpoint recomendado para polling de status após gerar PIX, Cripto ou abrir pop-up 3DS.',
        description:
          'Busca a cobrança no banco local e, caso já possua rede_tid, sincroniza o status atualizado diretamente na e-Rede.',
        auth: 'Público',
        rateLimit: '30 req / min por IP',
        cachePolicy: 'Padrão',
        tryIt: {
          enabled: true,
          pathParams: [
            { name: 'txid', placeholder: 'solsticiocampanha011234567', description: 'TXID alfanumérico (26–35 caracteres)' }
          ],
          queryParams: []
        },
        params: [
          {
            name: 'txid',
            location: 'path',
            type: 'string',
            required: true,
            description: 'Identificador interno da cobrança (26 a 35 caracteres alfanuméricos).'
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              txid: 'solsticiocampanhapa1234567',
              rede_tid: '10472612031200000001',
              tipo_pagamento: 'PIX',
              status: 'CONFIRMADA',
              valor: '50.00',
              brCode: '00020101021226...',
              criadoEm: '2026-12-03T18:00:00.000Z',
              atualizadoEm: '2026-12-03T18:01:15.000Z',
              meta_slug: 'palco-principal',
              campanhaId: 'palco-principal'
            }
          },
          {
            status: 404,
            label: '404 Not Found',
            body: {
              error: 'Cobrança não encontrada.'
            }
          }
        ]
      },
      {
        id: 'get-cobranca-tid',
        category: 'status',
        method: 'GET',
        path: '/api/cobranca/:tid',
        title: 'Consultar cobrança por TID da e-Rede',
        summary: 'Consulta direta na e-Rede pelo Transaction ID (TID) e sincroniza o status local.',
        description:
          'Útil quando o frontend já possui o rede_tid (ex.: PIX ou cartão sem fluxo 3DS pendente). Retorna também bandeira e parcelas.',
        auth: 'Público',
        rateLimit: '30 req / min por IP',
        cachePolicy: 'Padrão',
        tryIt: {
          enabled: true,
          pathParams: [
            { name: 'tid', placeholder: '10472612031200000001', description: 'TID da transação na e-Rede' }
          ],
          queryParams: []
        },
        params: [
          {
            name: 'tid',
            location: 'path',
            type: 'string',
            required: true,
            description: 'Transaction ID (TID) retornado pela e-Rede.'
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              txid: 'solsticiocampanhapa1234567',
              rede_tid: '10472612031200000001',
              tipo_pagamento: 'CREDITO',
              status: 'CONFIRMADA',
              valor: 100.0,
              brCode: null,
              criadoEm: '2026-12-03T18:00:00.000Z',
              atualizadoEm: '2026-12-03T18:00:05.000Z',
              bandeira: 'Visa',
              parcelas: 1,
              meta_slug: 'palco-principal',
              campanhaId: 'palco-principal'
            }
          },
          {
            status: 404,
            label: '404 Not Found',
            body: {
              error: 'Cobrança não encontrada na e-Rede.'
            }
          }
        ]
      },
      {
        id: 'post-check-memo',
        category: 'status',
        method: 'POST',
        path: '/api/check-payment-by-memo',
        title: 'Verificar e confirmar pagamento Stellar pelo memo',
        summary: 'Procura nas últimas 100 transações da conta Stellar o pagamento com o memo (txid) e confirma no banco.',
        description:
          'Ideal para o botão "Já paguei" na tela de checkout cripto. É idempotente: se já tiver sido confirmado pelo webhook, retorna 200 normalmente.',
        auth: 'Público',
        rateLimit: '10 req / 15 min por IP',
        cachePolicy: 'Sem cache (POST)',
        tryIt: { enabled: false },
        params: [
          {
            name: 'memo',
            location: 'body',
            type: 'string',
            required: true,
            description: 'Memo retornado na criação da cobrança CRIPTO (mesmo valor do txid, mínimo 10 caracteres).'
          }
        ],
        requestVariants: [
          {
            id: 'memo',
            label: 'Verificar por memo',
            body: {
              memo: 'solsticiocampanhapa1234570'
            }
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              message: 'Pagamento encontrado e confirmado com sucesso',
              hash: 'a1b2c3d4e5f6...',
              txid: 'solsticiocampanhapa1234570',
              valor: 25.0,
              currency: 'USDC',
              created_at: '2026-12-03T18:05:00Z',
              transacao: {
                id: 98,
                status: 'CONFIRMADA',
                confirmado_em: '2026-12-03T18:05:02.000Z'
              }
            }
          },
          {
            status: 404,
            label: '404 Not Found',
            body: {
              success: false,
              message: 'Pagamento não encontrado para este memo. Verifique se o pagamento foi realizado e aguarde alguns segundos.',
              memo: 'solsticiocampanhapa1234570'
            }
          }
        ]
      },
      {
        id: 'post-confirm-donation',
        category: 'status',
        method: 'POST',
        path: '/api/confirm-donation',
        title: 'Confirmar pagamento Stellar pelo hash da transação',
        summary: 'Valida o hash de 64 caracteres diretamente na rede Stellar (Horizon) e confirma a doação.',
        description:
          'Útil quando o usuário paga via carteira Freighter/extensão ou cola o hash da transação manualmente.',
        auth: 'Público',
        rateLimit: '10 req / 15 min por IP',
        cachePolicy: 'Sem cache (POST)',
        tryIt: { enabled: false },
        params: [
          {
            name: 'hash',
            location: 'body',
            type: 'string',
            required: true,
            description: 'Hash hexadecimal da transação Stellar (exatamente 64 caracteres).'
          },
          {
            name: 'txid',
            location: 'body',
            type: 'string',
            required: false,
            description: 'TXID interno da cobrança para correlação opcional.'
          }
        ],
        requestVariants: [
          {
            id: 'hash',
            label: 'Confirmar por hash',
            body: {
              hash: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
              txid: 'solsticiocampanhapa1234570'
            }
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              message: 'Pagamento confirmado com sucesso',
              hash: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
              txid: 'solsticiocampanhapa1234570',
              valor: 25.0,
              currency: 'USDC',
              transacao: {
                id: 99,
                status: 'CONFIRMADA',
                confirmado_em: '2026-12-03T18:06:00.000Z'
              }
            }
          },
          {
            status: 404,
            label: '404 Not Found',
            body: {
              error: 'Transação não encontrada na rede Stellar. Verifique se o hash está correto e se a transação foi confirmada.'
            }
          }
        ]
      },
      {
        id: 'get-doadores',
        category: 'doadores',
        method: 'GET',
        path: '/api/doadores',
        title: 'Listar doadores identificados (geral)',
        summary: 'Lista paginada de apoiadores não anônimos ordenados dos mais recentes para os mais antigos.',
        description:
          'Retorna apenas nome e data de criação (criado_em), preservando a privacidade de contato e valor individual.',
        auth: 'Público',
        rateLimit: 'Global / padrão',
        cachePolicy: 'Padrão',
        tryIt: {
          enabled: true,
          pathParams: [],
          queryParams: [
            { name: 'page', defaultValue: '1', placeholder: '1', description: 'Número da página (>= 1)' },
            { name: 'limit', defaultValue: '20', placeholder: '50', description: 'Itens por página (1 a 100)' }
          ]
        },
        params: [
          {
            name: 'page',
            location: 'query',
            type: 'integer',
            required: false,
            description: 'Número da página (padrão: 1).'
          },
          {
            name: 'limit',
            location: 'query',
            type: 'integer',
            required: false,
            description: 'Itens por página (1 a 100, padrão: 50).'
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              data: [
                {
                  nome: 'Maria Silva',
                  criado_em: '2026-12-03T18:00:00.000Z'
                }
              ]
            }
          }
        ]
      },
      {
        id: 'get-doadores-tickets',
        category: 'doadores',
        method: 'GET',
        path: '/api/doadores/tickets',
        title: 'Ranking de doadores e tickets de sorteio',
        summary: 'Lista doadores identificados com >= R$ 50 confirmados e sua quantidade de tickets (1 ticket / R$ 50).',
        description:
          'Calcula FLOOR(SUM(valor_confirmado) / 50) por doador identificado e ordena do maior total doado para o menor.',
        auth: 'Público',
        rateLimit: 'Global / padrão',
        cachePolicy: 'Padrão',
        tryIt: {
          enabled: true,
          pathParams: [],
          queryParams: [
            { name: 'page', defaultValue: '1', placeholder: '1', description: 'Número da página (>= 1)' },
            { name: 'limit', defaultValue: '20', placeholder: '50', description: 'Itens por página (1 a 100)' }
          ]
        },
        params: [
          {
            name: 'page',
            location: 'query',
            type: 'integer',
            required: false,
            description: 'Número da página (padrão: 1).'
          },
          {
            name: 'limit',
            location: 'query',
            type: 'integer',
            required: false,
            description: 'Itens por página (1 a 100, padrão: 50).'
          }
        ],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              success: true,
              data: [
                {
                  nome: 'Maria Silva',
                  tickets: 3
                },
                {
                  nome: 'João Souza',
                  tickets: 1
                }
              ]
            }
          }
        ]
      },
      {
        id: 'get-rewards-tiers',
        category: 'recompensas',
        method: 'GET',
        path: '/api/rewards/tiers',
        title: 'Listar faixas (tiers) de recompensa ativos',
        summary: 'Retorna os níveis de recompensa ativos com valor mínimo, nome, cor e ordem de exibição.',
        description:
          'Use este endpoint para renderizar a legenda ou cards de faixas de apoio (ex.: Bronze, Prata, Ouro) na página pública de doação.',
        auth: 'Público',
        rateLimit: 'Global / padrão',
        cachePolicy: 'Padrão',
        tryIt: {
          enabled: true,
          pathParams: [],
          queryParams: []
        },
        params: [],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              tiers: {
                bronze: {
                  min: 50,
                  name: 'Bronze',
                  color: '#cd7f32',
                  sort_order: 1,
                  active: true
                },
                silver: {
                  min: 150,
                  name: 'Prata',
                  color: '#9ca3af',
                  sort_order: 2,
                  active: true
                }
              }
            }
          }
        ]
      },
      {
        id: 'get-health',
        category: 'sistema',
        method: 'GET',
        path: '/health',
        title: 'Health check da API e banco de dados',
        summary: 'Verifica se o servidor Express e a conexão PostgreSQL estão online.',
        description:
          'Retorna HTTP 200 quando saudável ou 503 quando o banco está indisponível.',
        auth: 'Público',
        rateLimit: 'Global / padrão',
        cachePolicy: 'Padrão',
        tryIt: {
          enabled: true,
          pathParams: [],
          queryParams: []
        },
        params: [],
        responses: [
          {
            status: 200,
            label: '200 OK',
            body: {
              status: 'healthy',
              timestamp: '2026-12-03T19:50:00.000Z',
              database: 'connected'
            }
          },
          {
            status: 503,
            label: '503 Service Unavailable',
            body: {
              status: 'unhealthy',
              timestamp: '2026-12-03T19:50:00.000Z',
              database: 'disconnected'
            }
          }
        ]
      }
    ]
  };
}

module.exports = {
  getPublicApiDocs
};
