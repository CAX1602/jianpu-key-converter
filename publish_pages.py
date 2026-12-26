"""Commit current project changes (source + built index.html) and push to GitHub Pages on CAX1602.

Uses Git Credential Manager only for git push (never inject extra Authorization headers,
which previously conflicted with GCM and caused it to drop stored credentials).
"""
import hashlib
import json
import os
import subprocess
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_NAME = 'jianpu-key-converter'
BRANCH = 'main'
TOPICS = ['jianpu', 'jianpu-notation', 'musicxml', 'dizi', 'bamboo-flute', 'music-converter']
DESC = '网页版简谱 / 五线谱（MusicXML）调号转换器（纯前端零依赖，1= 任意调，含 A4 分页导出）'


def get_token():
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0', GCM_INTERACTIVE='never')
    p = subprocess.run(['git', 'credential', 'fill'], input=b'protocol=https\nhost=github.com\n\n',
                       capture_output=True, env=env, timeout=20)
    cred = {}
    for line in p.stdout.decode('utf-8', 'replace').splitlines():
        if '=' in line:
            k, v = line.split('=', 1)
            cred[k] = v
    if not cred.get('password'):
        raise RuntimeError('git credential fill 未取到 token（需先完成一次交互授权）')
    return cred['password']


def api(method, path, body=None, token=None, allow=(200, 201, 204)):
    data = json.dumps(body, ensure_ascii=False).encode('utf-8') if body is not None else None
    headers = {
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json; charset=utf-8',
        'User-Agent': 'jianpu-converter-publish',
        'X-GitHub-Api-Version': '2022-11-28',
    }
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request('https://api.github.com' + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read()
            return r.status, (json.loads(raw.decode('utf-8')) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8', 'replace')[:300]
        if e.code in allow:
            return e.code, None
        raise RuntimeError('GitHub API %s %s -> %d: %s' % (method, path, e.code, raw))


def run_git(args, timeout=90):
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0', GCM_INTERACTIVE='never')
    p = subprocess.run(args, cwd=HERE, capture_output=True, env=env, timeout=timeout)
    return p.returncode, p.stdout.decode('utf-8', 'replace').strip(), p.stderr.decode('utf-8', 'replace').strip()


def main():
    if not os.path.exists(os.path.join(HERE, 'index.html')):
        subprocess.run(['python', 'build.py'], cwd=HERE, check=True)

    remote_url = 'https://github.com/CAX1602/%s.git' % REPO_NAME
    rc, _, _ = run_git(['git', 'rev-parse', '--git-dir'])
    if rc != 0:
        run_git(['git', 'init', '-b', BRANCH])
    rc, _, _ = run_git(['git', 'remote', 'get-url', 'origin'])
    if rc != 0:
        run_git(['git', 'remote', 'add', 'origin', remote_url])
    else:
        run_git(['git', 'remote', 'set-url', 'origin', remote_url])

    # Fetch remote history and point local branch to it WITHOUT touching working tree files
    rc, out, err = run_git(['git', 'fetch', 'origin', BRANCH], timeout=90)
    if rc != 0:
        raise RuntimeError('git fetch failed: ' + err[:200])
    run_git(['git', 'reset', '--mixed', 'origin/' + BRANCH])

    paths = ['index.html', 'template.html', 'src', 'tests', 'build.py', 'publish_pages.py',
             'README.md', 'preview.png', 'LICENSE', '.gitignore', '.github']
    rc, out, err = run_git(['git', 'add', '--'] + paths)
    if rc != 0:
        raise RuntimeError('git add failed: ' + err)

    _, st_out, _ = run_git(['git', 'status', '--short'])
    print('staged/changed summary:\n' + st_out)
    rc, _, err = run_git(['git', '-c', 'commit.gpgsign=false', 'commit', '-m',
                          'Improve rhythm handling, add tuplet/transpose/A4 export, publish full source and CI'])
    _, head_sha, _ = run_git(['git', 'rev-parse', 'HEAD'])
    if rc != 0 and 'nothing to commit' not in err:
        # only allowed to proceed without new commit if nothing actually staged
        _, diff_cached, _ = run_git(['git', 'diff', '--cached', '--stat'])
        if diff_cached:
            raise RuntimeError('git commit failed: ' + err[:200])

    pushed = False
    for attempt in range(1, 6):
        rc, out, err = run_git(['git', '-c', 'http.version=HTTP/1.1', 'push', '-u', 'origin', BRANCH],
                               timeout=70)
        if rc == 0:
            pushed = True
            print('push ok on attempt', attempt)
            break
        print('push attempt', attempt, 'failed:', (err or out)[:160])
        time.sleep(4)
    if not pushed:
        raise RuntimeError('git push failed; if credentials expired, run interactive git push once to re-authorize CAX1602')

    token = get_token()
    _, me = api('GET', '/user', token=token)
    owner = me['login']
    live_url = 'https://%s.github.io/%s/' % (owner.lower(), REPO_NAME)
    api('PATCH', '/repos/%s/%s' % (owner, REPO_NAME),
        {'homepage': live_url, 'description': DESC}, token=token)
    st, _ = api('PUT', '/repos/%s/%s/topics' % (owner, REPO_NAME), {'names': TOPICS}, token=token)
    print('topics set status:', st)

    st, pg = api('POST', '/repos/%s/%s/pages' % (owner, REPO_NAME),
                 {'source': {'branch': BRANCH, 'path': '/'}}, token=token, allow=(200, 201, 409, 422))
    if pg is None:
        _, pg = api('GET', '/repos/%s/%s/pages' % (owner, REPO_NAME), token=token)

    # 1) Verify Pages serves exact git blob of index.html
    blob_bytes = subprocess.run(['git', 'show', 'HEAD:index.html'], cwd=HERE, capture_output=True).stdout
    want_sha = hashlib.sha256(blob_bytes).hexdigest()
    deadline = time.time() + 360
    n = 0
    while time.time() < deadline:
        n += 1
        try:
            with urllib.request.urlopen(urllib.request.Request(live_url, headers={'User-Agent': 'verify'}), timeout=20) as r:
                ok = r.status == 200 and hashlib.sha256(r.read()).hexdigest() == want_sha
                print('pages poll', n, 'match:', ok)
                if ok:
                    break
        except Exception as e:
            print('pages poll', n, type(e).__name__)
        time.sleep(8)
    else:
        raise RuntimeError('Pages content did not converge within timeout')

    # 2) Verify GitHub Actions test run conclusion for this commit
    run_id = None
    deadline = time.time() + 120
    while time.time() < deadline and run_id is None:
        st, runs = api('GET', '/repos/%s/%s/actions/runs?per_page=10' % (owner, REPO_NAME), token=token, allow=(200,))
        for r in (runs or {}).get('workflow_runs', []):
            if r.get('head_sha') == head_sha:
                run_id = r['id']
                break
        if run_id is None:
            print('waiting for Actions run to appear...')
            time.sleep(5)

    if run_id:
        deadline = time.time() + 300
        while time.time() < deadline:
            _, run = api('GET', '/repos/%s/%s/actions/runs/%s' % (owner, REPO_NAME, run_id), token=token)
            print('actions status:', run.get('status'), run.get('conclusion'))
            if run.get('status') == 'completed':
                if run.get('conclusion') != 'success':
                    _, jobs = api('GET', '/repos/%s/%s/actions/runs/%s/jobs' % (owner, REPO_NAME, run_id), token=token)
                    for j in jobs.get('jobs', []):
                        print('job:', j.get('name'), j.get('conclusion'))
                    raise RuntimeError('GitHub Actions tests failed: ' + str(run.get('html_url')))
                print('LIVE_VERIFIED ' + live_url)
                print('CI_VERIFIED success')
                print('REPO_URL https://github.com/%s/%s' % (owner, REPO_NAME))
                return
            time.sleep(8)
        print('Actions still running after timeout (Pages already verified):', live_url)
    else:
        print('Actions run not found yet (Pages verified); check repo Actions tab later')


if __name__ == '__main__':
    main()
