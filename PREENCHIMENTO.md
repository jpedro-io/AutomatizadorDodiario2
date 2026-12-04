# 📝 Guia de Preenchimento do Diário (`PREENCHIMENTO.md`)

Este guia explica exatamente como estruturar o arquivo de texto (`.txt`) ou `.json` do seu diário para que a extensão **SIGP Diário Automático** reconheça todas as datas, disciplinas, feriados e sábados letivos sem erros.

Você pode consultar um arquivo completo pronto para referência em:  
👉 **[`exemplos/diario_exemplo.txt`](./exemplos/diario_exemplo.txt)**

---

## 📌 1. A Regra de Ouro do Formato `.txt`

O formato padrão usa **blocos verticais por dia**, separados por **uma linha em branco**:

1. **Primeira linha do bloco:** Dia da semana + `-` + Data completa com 4 dígitos no ano (`DD/MM/AAAA`).
2. **Linhas seguintes:** Uma disciplina/atividade abaixo da outra, iniciando com `- `.
3. **Separação entre dias:** Deixe sempre **uma linha vazia** entre um dia e o próximo.

### Exemplo padrão:

```text
Quinta-feira - 10/09/2026
- Geografia: EF05GE08 — Mapas temáticos e representações cartográficas
- Português: EF35LP03 — Identificação da ideia central em textos informativos
- Matemática: EF05MA06 — Noções iniciais de porcentagem no cotidiano
- História: EF05HI01 — Povos antigos, cultura material e registros históricos

Segunda-feira - 14/09/2026
- Português: EF05LP04 — Pontuação, entonação e expressividade na leitura
- Matemática: EF05MA07 — Operações com números racionais na forma decimal
```

---

## 🧩 2. Como Escrever Casos Especiais

### A) Feriados e Recessos (Ignorados Automaticamente)
Se você anotar um feriado ou recesso no arquivo, basta colocar `- Feriado` ou `- Recesso` na linha abaixo da data (ou simplesmente omitir o dia do arquivo). A extensão **pulará essa data automaticamente**.

```text
Segunda-feira - 02/11/2026
- Feriado
```

---

### B) Sábados Letivos (Tentativa Inteligente)
Às vezes o diário físico agrupa a **Sexta-feira e o Sábado Letivo** na mesma folha, ou possui um sábado avulso que você quer que a extensão tente lançar caso esteja liberado no calendário do SIGP (e pule sem travar caso esteja bloqueado).

**Formato conjugado (mesmo conteúdo na sexta e no sábado):**
```text
Sexta-feira (e Sábado Letivo) - 11/09/2026 e 12/09/2026
- História: EF05HI02 — Organização social e cidadania ao longo do tempo
- Português: EF15LP05 — Planejamento e produção coletiva de texto narrativo
- Matemática: EF05MA06 — Resolução de situações-problema com porcentagens
```
*(A extensão lançará `11/09/2026` normalmente e tentará `12/09/2026` como opcional).*

**Formato de sábado avulso:**
```text
Sábado Letivo - 26/09/2026
- Projeto de Leitura: Roda literária e apresentação de trabalhos
```
*(Qualquer cabeçalho contendo `Sábado` ou `(opcional)` é tratado automaticamente com segurança: se o dia estiver bloqueado no SIGP, ele avança para o próximo dia letivo sem interromper o lote).*

---

### C) Avaliações, Projetos, Reuniões ou Eventos Escolares
Não é obrigatório ter código da BNCC em todas as linhas. Eventos ou avaliações podem ser descritos livremente:

```text
Terça-feira - 15/12/2026
- Confraternização da turma

Quarta-feira - 16/12/2026
- Reunião de Pais e Mestres
```

---

### D) Disciplina Apenas com Código da BNCC (Sem Descrição)
Se no diário físico houver apenas o código da habilidade preenchido em alguma aula, escreva somente a disciplina e o código (ou use `— (Conteúdo em branco)`, pois a extensão remove o aviso `(Conteúdo em branco)` automaticamente antes de salvar no SIGP):

```text
Sexta-feira - 04/12/2026
- História: EF05HI02 — Organização do poder político
- Artes: EF15AR04
```

---

## ✅ Certo vs. ❌ Errado (Erros Comuns)

| Situação | ❌ Errado (Evite) | ✅ Certo (Use assim) |
| :--- | :--- | :--- |
| **Formato da data** | `Quinta - 10/09/26` *(ano com 2 dígitos)* ou `10-09-2026` | `Quinta-feira - 10/09/2026` *(sempre `DD/MM/AAAA` com barras)* |
| **Dia com 1 dígito** | `Terça-feira - 3/11/2026` | `Terça-feira - 03/11/2026` *(sempre 2 dígitos para dia e mês)* |
| **Quebra entre dias** | Colar todos os dias grudados sem linha vazia entre eles | Deixar **1 linha em branco** separando cada dia |
| **Todas as aulas na mesma linha** | `- Português: Leitura / Matemática: Frações` *(se quiser vertical)* | Uma disciplina por linha, uma abaixo da outra |

---

## 🤖 3. Dica: Transcrevendo Fotos do Diário Físico com IA

Se o seu diário está escrito à mão no papel, você não precisa digitar tudo manualmente! Tire fotos legíveis das páginas em ordem cronológica, anexe em um assistente multimodal (como o **Arena.ai**) e envie o prompt abaixo:

```text
Transcreva todas as páginas anexadas do meu diário de classe em português (pt-BR),
seguindo EXATAMENTE este formato vertical separado por uma linha em branco entre os dias:

Dia da semana - DD/MM/AAAA
- Disciplina: CÓDIGO_BNCC — Conteúdo trabalhado na linha
- Disciplina: CÓDIGO_BNCC — Conteúdo trabalhado na linha

Regras obrigatórias:
1. Use sempre datas completas com barras e 4 dígitos no ano (ex.: 03/11/2026).
2. Liste apenas o cabeçalho do dia e as aulas uma abaixo da outra (sem tabelas Markdown e sem comentários extras).
3. Se uma folha tiver Sexta-feira e Sábado Letivo juntos, escreva o cabeçalho assim:
   Sexta-feira (e Sábado Letivo) - DD/MM/AAAA e DD/MM/AAAA
4. Se um dia estiver marcado como feriado, escreva:
   Dia da semana - DD/MM/AAAA
   - Feriado
5. Gere ao final um arquivo .txt limpo em UTF-8 para download.
```

Depois de baixar e revisar rapidamente o `.txt`, ele já estará **100% pronto** para importar na extensão!

---

## 📥 4. Como Carregar o Seu Arquivo na Extensão

Você pode escolher qualquer uma das duas formas abaixo:

### Opção 1 — Direto pelo Navegador (Mais Fácil, Sem Mexer em Código)
1. Com a extensão instalada, abra a tela do calendário no **SIGP - Educação**.
2. No painel flutuante **📚 SIGP Diário Automático**, clique no botão azul **📂 Importar Diário (.txt / .json)**.
3. Selecione o seu arquivo `.txt` no computador *(ou cole o texto na caixa e clique em **Carregar Texto**)*.
4. Pronto! O aviso amarelo de *Modo Exemplo* desaparecerá e a fila mostrará todas as suas datas.

### Opção 2 — Embutindo no Código via Script Python (Opcional)
Se você clonou o repositório e prefere deixar seu diário já gravado dentro de `extension/dados_diario.js`:

```bash
python3 scripts/converter_txt_para_extensao.py caminho/para/meu_diario.txt
```

Em seguida, recarregue a extensão em `opera://extensions` (ou `chrome://extensions`) e atualize a aba do SIGP (`F5`).

> 🔒 **Atenção ao subir para o GitHub:** se usar a Opção 2 com dados reais de uma turma, **não faça `git commit` do arquivo `extension/dados_diario.js` modificado** em repositórios públicos. Para testar ou publicar no GitHub, mantenha sempre dados fictícios!
