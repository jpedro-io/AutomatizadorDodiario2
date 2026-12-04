#!/usr/bin/env python3
"""
Converte um arquivo .txt de diário escolar (seguindo o padrão do PREENCHIMENTO.md)
e atualiza automaticamente o arquivo extension/dados_diario.js.

Uso:
    python3 scripts/converter_txt_para_extensao.py caminho/para/meu_diario.txt
"""

import json
import os
import re
import sys


def parse_diario_txt(content: str):
    blocks = [b.strip() for b in re.split(r'\n\s*\n', content.strip()) if b.strip()]
    entries = []

    for block in blocks:
        lines = [l.strip() for l in block.splitlines() if l.strip()]
        if len(lines) < 2:
            continue

        header = lines[0]
        raw_items = lines[1:]
        dates = re.findall(r'\d{2}/\d{2}/\d{4}', header)
        if not dates:
            continue

        weekday = re.split(r'\s+[-–—]\s+', header)[0].strip() or 'Dia Letivo'
        cleaned_items = [
            re.sub(r'\s*[—–-]\s*\(conte[uú]do em branco\)', '', item, flags=re.IGNORECASE).strip()
            for item in raw_items
            if item.strip()
        ]

        # Ignora feriados, recessos ou dias explicitamente em branco
        if len(cleaned_items) == 1 and re.search(r'^(?:[-•*]\s*)?(feriado|recesso|\(em branco\))\b', cleaned_items[0], re.IGNORECASE):
            continue

        if len(dates) >= 2:
            entries.append({
                "date": dates[0],
                "weekday": re.sub(r'\(.*?\)', '', weekday).strip() or "Sexta-feira",
                "items": cleaned_items,
                "optional": False,
            })
            entries.append({
                "date": dates[1],
                "weekday": "Sábado Letivo",
                "items": cleaned_items,
                "optional": True,
            })
        else:
            is_opt = any(k in header.lower() for k in ('opcional', 'sábado', 'sabado'))
            entries.append({
                "date": dates[0],
                "weekday": weekday,
                "items": cleaned_items,
                "optional": is_opt,
            })

    return entries


def main():
    if len(sys.argv) < 2:
        print("Uso: python3 scripts/converter_txt_para_extensao.py <arquivo_diario.txt>")
        sys.exit(1)

    input_path = sys.argv[1]
    if not os.path.isfile(input_path):
        print(f"Erro: arquivo não encontrado: {input_path}")
        sys.exit(1)

    with open(input_path, 'r', encoding='utf-8') as f:
        raw = f.read()

    entries = parse_diario_txt(raw)
    if not entries:
        print("Erro: nenhuma data válida encontrada. Consulte o guia PREENCHIMENTO.md.")
        sys.exit(1)

    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_js = os.path.join(repo_root, 'extension', 'dados_diario.js')

    label = f"Diário Personalizado ({entries[0]['date']} a {entries[-1]['date']})"
    js_payload = (
        "// Gerado automaticamente por scripts/converter_txt_para_extensao.py\n"
        "window.__SIGP_DEFAULT_DIARIO__ = "
        + json.dumps({"isExample": False, "label": label, "entries": entries}, ensure_ascii=False, indent=2)
        + ";\n"
    )

    with open(out_js, 'w', encoding='utf-8') as f:
        f.write(js_payload)

    print(f"✅ Sucesso! {len(entries)} datas gravadas em: {out_js}")
    print(f"   Período: {entries[0]['date']} até {entries[-1]['date']}")


if __name__ == '__main__':
    main()
