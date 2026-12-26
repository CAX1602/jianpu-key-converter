import io
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def read(rel):
    return io.open(os.path.join(HERE, rel), encoding='utf-8', newline=None).read().replace('\r\n', '\n')


t = read('template.html')
for key, rel in [('CORE_JS', 'src/core.js'), ('RENDER_JS', 'src/render.js'), ('APP_JS', 'src/app.js')]:
    code = read(rel)
    assert '</script' not in code.lower(), rel + ' contains </script'
    t = t.replace('/*__' + key + '__*/', code)

repo_index = os.path.join(HERE, 'index.html')
io.open(repo_index, 'w', encoding='utf-8', newline='\n').write(t)
root_copy = os.path.abspath(os.path.join(HERE, '..', 'jianpu_key_converter.html'))
io.open(root_copy, 'w', encoding='utf-8', newline='\n').write(t)
print('built index.html bytes:', os.path.getsize(repo_index), 'and copy', root_copy)
