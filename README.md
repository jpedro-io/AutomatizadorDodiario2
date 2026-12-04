# 📚 SIGP Diário Automático

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-2e8555?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Navegadores-Opera%20GX%20%7C%20Chrome%20%7C%20Edge%20%7C%20Brave-ff1b2d?style=for-the-badge&logo=opera&logoColor=white" alt="Browsers" />
  <img src="https://img.shields.io/badge/JavaScript-Vanilla%20ES6+-f7df1e?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript" />
  <img src="https://img.shields.io/badge/Python-3.8+-3776ab?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/Privacidade-100%25%20Local%20(LGPD)-10b981?style=for-the-badge" alt="LGPD" />
  <img src="https://img.shields.io/badge/Licen%C3%A7a-MIT-blue?style=for-the-badge" alt="MIT License" />
</p>

> Extensão de navegador open-source para **lançamento automatizado em lote de diários de classe** no portal **SIGP - Educação** (`educacao.sintesetecnologia.com.br`), preservando integralmente a chamada dos alunos e lidando automaticamente com as peculiaridades de navegação JSF/PrimeFaces do sistema.

---

## 🎯 O Problema

Professores da rede pública que registram o planejamento em diários físicos frequentemente precisam transcrever e lançar **50 a 70 dias letivos por trimestre** manualmente no portal **SIGP - Educação**. Na prática, esse processo esbarra em vários atritos repetitivos:

1. **Reset constante do calendário:** toda vez que um dia de setembro, outubro ou novembro é salvo, o SIGP redireciona para a tela inicial resetando o calendário de volta para o **mês atual** — obrigando o professor a navegar pelos meses anteriores dezenas de vezes.
2. **Recarregamento completo de página (`.xhtml`):** por ser uma aplicação **Jakarta Faces (JSF) + PrimeFaces**, cada etapa troca de URL (`frequenciafundamentalumdados.xhtml` ↔ `frequenciafundamentalum.xhtml`), o que interrompe scripts simples executados no console.
3. **Risco de sobrescrita em dias bloqueados:** clicar em um sábado não letivo ou avançar antes do término da fila AJAX do PrimeFaces pode abrir a data padrão do dia atual por engano.

O **SIGP Diário Automático** transforma horas de digitação mecânica em um processo supervisionado de **3 a 4 minutos**, com travas de segurança em cada etapa.

---

## ✨ Funcionalidades Principais

- 📂 **Importação Direta sem Editar Código:** carregue seu arquivo `.txt` ou `.json` (ou cole o texto) diretamente pelo painel flutuante da extensão.
- 🗓️ **Retorno Automático de Mês/Ano:** detecta o reset do calendário após cada salvamento e navega de volta para o mês correto (`Set`, `Out`, `Nov`, `Dez`, etc.), aguardando a fila AJAX do PrimeFaces estabilizar.
- 🛑 **Trava Estrita de Segurança de Data:** antes de preencher ou clicar em *Salvar*, a extensão lê o cabeçalho aberto na página (`Trimestre - DD/MM/AAAA`) e confirma se corresponde exatamente à data esperada na fila.
- 👥 **Chamada 100% Intacta:** preenche exclusivamente o campo *Unidades Temáticas / Atividades Trabalhadas* (30.000 caracteres), sem alterar caixas de presença/falta dos alunos nem opções da BNCC.
- 🧪 **Modo "Testar 1 Dia":** executa o ciclo completo de apenas **uma data** e pausa automaticamente para conferência visual antes de liberar o lote inteiro.
- ⏭️ **Tratamento Inteligente de Feriados e Sábados Letivos:** ignora feriados automaticamente e tenta lançar sábados letivos opcionais apenas se estiverem habilitados no calendário da escola.
- 💾 **Progresso Persistente:** salva cada dia concluído no `localStorage` do navegador — se a internet cair ou você fechar o navegador, basta retomar exatamente de onde parou.

---

## 🛠️ Ferramentas e Tecnologias Utilizadas

Este projeto foi construído combinando automação de navegador, engenharia reversa de DOM e processamento assistido de documentos:

| Camada / Etapa | Ferramenta / Tecnologia | Papel no Projeto |
| :--- | :--- | :--- |
| **Transcrição & Engenharia** | **Arena.ai (Agent Mode)** | Leitura óptica assistida de páginas manuscritas do diário físico, padronização de códigos da BNCC e arquitetura da máquina de estados. |
| **Extensão de Navegador** | **Chromium Manifest V3** | Injeção segura de scripts e estilos (`content_scripts` + `web_accessible_resources`) compatível com Opera GX, Chrome, Edge e Brave. |
| **Automação Front-end** | **JavaScript Vanilla (ES2022)** | Máquina de estados assíncrona sem dependências pesadas, parser embutido de `.txt`/`.json` e painel flutuante arrastável. |
| **Integração JSF / PrimeFaces** | **DOM Events + PrimeFaces Queue** | Sincronização com `PrimeFaces.ajax.Queue` e `jQuery.active` para respeitar o ciclo de vida do `javax.faces.ViewState` tanto em `<p:calendar>` quanto em `<p:datePicker>`. |
| **Persistência Local** | **Web Storage API (`localStorage`)** | Manutenção transacional do estado (`select_date` → `awaiting_form` → `saving`) entre navegações completas `.xhtml`. |
| **Scripts Utilitários & Ícones** | **Python 3 + Pillow (PIL)** | Script CLI opcional para converter/validar arquivos `.txt` em `dados_diario.js` e geração programática dos ícones da extensão. |

---

## 🔄 Arquitetura e Fluxo de Funcionamento

```mermaid
flowchart TD
    A[Tela do Calendário SIGP<br/>frequenciafundamentalumdados.xhtml] -->|Lê próxima data pendente no localStorage| B[Navega Mês/Ano no Datepicker<br/>Aguarda PrimeFaces AJAX Idle]
    B --> C{Dia está habilitado<br/>no calendário?}
    C -- Não e é Sábado Opcional --> D[Marca como Pulado ⏭️<br/>Avança para próxima data]
    D --> A
    C -- Sim --> E[Seleciona o Dia + Clica em Acessar]
    E --> F[Tela de Lançamento SIGP<br/>frequenciafundamentalum.xhtml]
    F --> G{Data no topo da página ==<br/>Data esperada na fila?}
    G -- Não! Proteção Ativada --> H[Não altera nada 🛑<br/>Pausa ou clica em Voltar]
    G -- Sim! Confirmado --> I[Preenche Textarea de Atividades<br/>Mantém presença dos alunos intacta]
    I --> J[Clica em Salvar 💾]
    J -->|SIGP salva e reseta calendário para o mês atual| K[Confirma retorno ao Calendário<br/>Marca data como Salva ✅]
    K --> A
```

---

## 🚀 Como Instalar (Opera GX, Chrome, Edge ou Brave)

1. **Baixe ou clone este repositório:**
   ```bash
   git clone https://github.com/jpedro-io/AutomatizadorDodiario2.git
   ```
   *(Se baixou como `.zip`, extraia para uma pasta comum no computador).*

2. **Abra a página de extensões do seu navegador:**
   - **Opera / Opera GX:** `opera://extensions`
   - **Google Chrome:** `chrome://extensions`
   - **Microsoft Edge:** `edge://extensions`
   - **Brave:** `brave://extensions`

3. Ative a chave **Modo do desenvolvedor** (*Developer mode*) no canto superior direito.

4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta **`extension`** que está dentro deste repositório.

---

## 📖 Como Preparar e Usar o Seu Diário

> ⚠️ **Importante:** Por padrão, a extensão vem carregada apenas com **dados fictícios de demonstração** (`exemplos/diario_exemplo.txt`). Antes de rodar em produção, prepare o arquivo do seu diário seguindo o guia detalhado em **[PREENCHIMENTO.md](./PREENCHIMENTO.md)**.

1. Prepare seu arquivo `.txt` seguindo as instruções em **[PREENCHIMENTO.md](./PREENCHIMENTO.md)** (lá também há um **prompt pronto** caso queira transcrever fotos do seu caderno/diário físico automaticamente).
2. Faça login no **SIGP - Educação** e abra a turma desejada na tela de **Frequência** (onde aparece o calendário **`Informe uma Data:`**).
3. No painel verde **📚 SIGP Diário Automático** (canto direito da tela):
   - Clique em **📂 Importar Diário (.txt / .json)** e selecione o seu arquivo `.txt` (ou cole o conteúdo na caixa).
   - Confira a **Prévia do dia selecionado** no próprio painel.
   - Clique em **🧪 Testar 1 Dia** para acompanhar o primeiro lançamento completo e validar o resultado.
   - Estando tudo certo, clique em **▶️ Iniciar Automação**!

---

## 📂 Estrutura do Projeto

```text
AutomatizadorDodiario2/
├── extension/                        # Pasta que deve ser carregada no navegador (Load unpacked)
│   ├── icons/                        # Ícones 48x48 e 128x128 da extensão
│   ├── manifest.json                 # Configuração Manifest V3
│   ├── loader.js                     # Injetor seguro de estilos e scripts no contexto da página
│   ├── dados_diario.js               # Dataset inicial (contém apenas dados fictícios de exemplo)
│   ├── sigp_automator.js             # Motor de automação, parser .txt/.json e painel flutuante
│   └── sigp_automator.css            # Estilos isolados do painel flutuante
├── exemplos/
│   ├── diario_exemplo.txt            # Modelo vertical em texto simples pronto para copiar/adaptar
│   └── diario_exemplo.json           # Modelo equivalente estruturado em JSON
├── scripts/
│   └── converter_txt_para_extensao.py # Utilitário opcional para embutir um .txt em dados_diario.js
├── PREENCHIMENTO.md                  # Guia completo de formatação + prompt de transcrição por foto
├── README.md                         # Documentação principal do projeto
├── LICENSE                           # Licença MIT
└── .gitignore                        # Proteção contra envio acidental de diários pessoais ao Git
```

---

## 🔒 Privacidade, Segurança e LGPD

- **Execução 100% Local:** a extensão não possui servidor externo, telemetria, analytics nem chamadas de rede. Tudo roda exclusivamente dentro da aba do seu navegador.
- **Zero Dados Sensíveis no Repositório:** nenhum nome de professor, escola, município ou aluno real faz parte deste código. O arquivo `.gitignore` já está configurado para ignorar arquivos pessoais como `*meu_diario*` e pastas de fotos.

---

## 📄 Licença

Distribuído sob a licença **MIT**. Veja o arquivo [LICENSE](./LICENSE) para mais detalhes.
