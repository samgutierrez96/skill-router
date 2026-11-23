"""Read-only display excerpts from the registry/inventory-selected Notes owner."""
import re
from source_catalog import digest


def excerpts(text):
    """Keep source scope alongside each quote/template, including alternatives."""
    headings = list(re.finditer(r'^(#{1,2}) (.+)$', text, re.M))
    entries = []
    part = ''
    for index, match in enumerate(headings):
        if match[1] == '#':
            part = match[2]
            continue
        if not re.match(r'PART [4-9]\b', part):
            continue
        end = headings[index + 1].start() if index + 1 < len(headings) else len(text)
        body = text[match.end():end].strip()
        # Sections, not free-floating sentences: retain conditions and source
        # notes so alternative branches never masquerade as a universal rule.
        snippets = [' '.join(re.sub(r'^> ?', '', row, flags=re.M).split())
                    for row in re.findall(r'^> .*(?:\n>.*)*', body, re.M)]
        templates = re.findall(r'^```[^\n]*\n(.*?)\n```', body, re.M | re.S)
        for template in templates:
            solution = re.search(r'^Solution Offered: (.+)$', template, re.M)
            if (solution and all(label in template for label in (
                    'Property Address:', 'Reason for Call:', 'Customer Concerns:', 'Follow Up Link:'))):
                snippets.append(solution[1])
        if not snippets:
            continue
        title = match[2]
        aliases = []
        for row in text.splitlines():
            if row.startswith('| ') and f'"{title}"' in row:
                aliases.extend(item.strip() for item in row.split('|')[1].split(','))
        entries.append({'id':digest(part + '\n' + title)[:16], 'title':title,
                        'section':part, 'aliases':list(dict.fromkeys(aliases)),
                        'context':body, 'wording':list(dict.fromkeys(snippets)),
                        'section_sha256':digest(body)})
    return entries


def bundle(catalog):
    sources = catalog.snapshot('xa-notes')
    owner = str(catalog.registry['xa-notes'])
    source = sources[owner]
    entries = excerpts(source['text'])
    if not entries or len({entry['id'] for entry in entries}) != len(entries):
        raise ValueError('Saved wording sections are missing or ambiguous. Review the owning source.')
    return {'format':1, 'generated_from':'registry/inventory-selected Notes owner; do not edit prose here',
            'source':{'route':'xa-notes', 'label':'XA Post Call Notes',
                      'path':source['record']['source'], 'sha256':digest(source['text'])},
            'entries':entries}
