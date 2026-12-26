#!/usr/bin/env python3
"""OkLoop 查询与通知脚本，供 Agent 对话、定时工作摘要和待确认通知共用。

用法：
  okloop_report.py status                    各 Loop 当前状态、积压、待确认数（JSON）
  okloop_report.py window --today            今天 0 点到现在的统计（JSON）
  okloop_report.py window --hours N          最近 N 小时的统计（JSON）
  okloop_report.py window --last-hour        上一个整点小时（摘要任务用，空时段输出 EMPTY）
  okloop_report.py work --today|--hours N|--last-hour
                                             原始采集事件（企信会话、本人 Agent 提问、浏览页面等）+ OkLoop 任务，用于工作摘要和日报
  okloop_report.py inbox                     当前待我确认的任务和待审批的 Skill 修改（JSON）
  okloop_report.py notify                    只输出新增的待确认项，没有就不输出（通知任务用）
  okloop_report.py cli ARGS...               用同一版本的 OkLoop CLI 执行，等同 okloop ARGS...
所有数字都从 OkLoop 数据计算，只读。

环境变量：
  OKLOOP_BIN             okloop.js 路径，默认用本 skill 所在 OkLoop 包的 bin/okloop.js
  OKLOOP_NOTIFY_STATE    notify 记录已通知项的文件，默认 ~/.okloop/notify/notified.json
  OKLOOP_HOME / OKLOOP_DB OkLoop 数据目录或数据库，默认 ~/.okloop/data.db（只读打开）
  OKLOOP_AUTO_PROMPTS    用 | 分隔的提示词开头，命中的 Agent 会话算程序发起，不计入本人工作
  OKLOOP_NOTIFY_FOOTER   通知消息末尾署名，默认 From OkLoop
"""
import json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.realpath(__file__))
OKLOOP = os.environ.get('OKLOOP_BIN') or os.path.normpath(os.path.join(HERE, '..', '..', '..', 'bin', 'okloop.js'))
STATE = os.environ.get('OKLOOP_NOTIFY_STATE') or os.path.expanduser('~/.okloop/notify/notified.json')
FOOTER = os.environ.get('OKLOOP_NOTIFY_FOOTER') or 'From OkLoop'
CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'


class OkLoopDown(Exception):
    pass


def core(action, *args):
    cmd = ['node', OKLOOP, 'core', action, *args]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        if proc.returncode or not proc.stdout.strip():
            raise OkLoopDown((proc.stderr or proc.stdout or 'CLI 没有返回数据')[:500])
        j = json.loads(proc.stdout)
    except Exception as e:
        raise OkLoopDown(str(e))
    if not j.get('ok'):
        raise OkLoopDown(j.get('error') or 'unknown error')
    return j['data']


def ulid_ms(i):
    n = 0
    for ch in str(i)[:10]:
        n = n * 32 + CROCKFORD.index(ch)
    return n


def fmt(ms):
    return time.strftime('%m-%d %H:%M', time.localtime(ms / 1000)) if ms else ''


def title(content):
    for line in (content or '').splitlines():
        if line.strip():
            return line.strip()[:80]
    return ''


def draft(content):
    lines = (content or '').splitlines()
    for k, line in enumerate(lines):
        s = line.strip()
        if s.startswith('拟回复'):
            rest = s.split('：', 1)[1].strip() if '：' in s else ''
            if not rest and k + 1 < len(lines):
                rest = lines[k + 1].strip()
            return rest[:120]
    return ''


def status():
    ov = core('monitor.overview')
    inbox = core('work.inbox')
    patches = [p for p in core('evolution.list') if p.get('status') == 'pending']
    rows = []
    for l in ov.get('loops', []):
        st = core('flow.status', l['id'])
        backlog = sum(max(0, (i.get('total') or 0) - (i.get('consumed') or 0)) for i in l.get('inputs', []))
        rows.append({
            'loop': l['name'], 'id': l['id'], 'enabled': l.get('enabled'),
            'stages': {k: ('忙' if st[k].get('running') else '闲') for k in ('analyze', 'execute', 'evolve')},
            'backlog': backlog, 'nextBatch': l.get('nextBatch'),
            'runnableTasks': st['execute'].get('runnable'), 'retrying': st['execute'].get('retrying'),
            'pendingApply': st.get('pendingApply'),
            'sources': [{'name': i['name'], 'total': i.get('total'), 'consumed': i.get('consumed'), 'enabled': i.get('enabled')} for i in l.get('inputs', [])],
            'waitingHitl': sum(1 for t in inbox if t.get('loop_id') == l['id']),
        })
    return {
        'now': fmt(ov.get('now')), 'loops': rows,
        'last24h': {k: ov.get(k) for k in ('events', 'tasks', 'finished', 'success', 'successRate', 'intervened', 'interventionRate')},
        'agentUsage24h': ov.get('usage'),
        'pendingSkillPatches': len(patches),
    }


def window(start, end):
    out = {'from': fmt(start), 'to': fmt(end), 'loops': []}
    total = 0
    for l in core('flow.list'):
        report = core('report.summary', l['id'], '--json', json.dumps({'from':start,'to':end}))['loops'][0]
        tasks = report['tasks']
        names = {x.get('key'): x.get('name') for x in l.get('taskTypes') or []}
        def inwin(ms):
            return ms is not None and start <= ms < end
        created = [t for t in tasks if inwin(t.get('created_at'))]
        finished = [t for t in tasks if inwin(t.get('finished_at') or (t.get('updated_at') if t['status'] in ('succeeded', 'failed', 'cancelled', 'rejected') else None))]
        def item(t):
            return {'id': t['id'], 'short': t['id'][-4:], 'title': title(t.get('content')), 'type': rule_name(names, t.get('task_type')),
                    'status': t['status'], 'time': fmt(t.get('finished_at') or t.get('updated_at')),
                    'result': title(t.get('result')) if t.get('result') else ''}
        by = lambda s: [item(t) for t in finished if t['status'] == s]
        runs = report['stages']
        stage = {}
        for r in runs:
            s = stage.setdefault(r['stage'], {'runs': 0, 'failed': 0})
            s['runs'] += 1
            s['failed'] += r['status'] == 'failed'
        row = {
            'loop': l['name'],
            'createdTasks': len(created),
            'succeeded': by('succeeded'), 'failed': by('failed'),
            'rejected': by('rejected'), 'cancelled': by('cancelled'),
            'newWaitingHitl': [item(t) for t in created if t['status'] == 'waiting_hitl'],
            'stageRuns': stage,
            'timeline': [{'id': x['id'], 'at': fmt(x['at']), 'title': x['title'], 'detail': x['detail'][:200]} for x in report['timeline'][-50:]],
            'sources': report['sources'],
        }
        total += len(created) + len(finished)
        out['loops'].append(row)
    try:
        skill_ids = {l.get('skillId') for l in core('flow.list') if l.get('skillId')}
        lessons = []
        for sid in skill_ids:
            lessons += [{'topic': x['topic'], 'state': x.get('state')} for x in core('evolution.lessons', sid) if start <= ulid_ms(x['id']) < end]
        patches = [{'file': p.get('file'), 'status': p.get('status')} for p in core('evolution.list') if start <= (p.get('created') or 0) < end]
    except OkLoopDown:
        lessons, patches = [], []
    out['newLessons'] = lessons
    out['newSkillPatches'] = patches
    total += len(lessons) + len(patches)
    out['empty'] = total == 0
    return out


def rule_name(names, key):
    if not key:
        return '未归类'
    return names.get(key) or (key[5:] if key.startswith('auto:') else key)


def inbox():
    items = []
    for l in core('flow.list'):
        names = {x.get('key'): x.get('name') for x in l.get('taskTypes') or []}
        for t in core('work.list', l['id']):
            if t['status'] != 'waiting_hitl':
                continue
            items.append({'id': t['id'], 'short': t['id'][-4:], 'loop': l['name'], 'rule': rule_name(names, t.get('task_type')),
                          'createdMs': t.get('created_at') or 0, 'created': fmt(t.get('created_at')),
                          'title': title(t.get('content')), 'draft': draft(t.get('content'))})
    items.sort(key=lambda x: x['createdMs'])
    patches = [{'id': p['id'], 'short': p['id'][-4:], 'file': p.get('file'), 'created': fmt(p.get('created'))}
               for p in core('evolution.list') if p.get('status') == 'pending']
    return {'tasks': items, 'skillPatches': patches}


def load_state():
    try:
        with open(STATE) as f:
            return json.load(f)
    except Exception:
        return {'ids': [], 'down': False}


def save_state(s):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    tmp = STATE + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(s, f)
    os.replace(tmp, STATE)


HEAD = '<span style="font-size:13px;font-weight:bold;color:#1f2329">{}</span>'
FOOT = '<span style="font-size:12px;color:#545861">{}</span>'.format(FOOTER)


def notify():
    s = load_state()
    try:
        box = inbox()
    except OkLoopDown as e:
        if not s.get('down'):
            s['down'] = True
            save_state(s)
            print(HEAD.format('【OkLoop 不可用】') + '\n\n---\n\n查询待确认任务失败：' + str(e)[:200] + '\n请在本机检查 okloop 是否在运行。恢复前不再重复提醒。\n\n\n---\n\n' + FOOT)
        return
    current = [t['id'] for t in box['tasks']] + ['patch:' + p['id'] for p in box['skillPatches']]
    seen = set(s.get('ids', []))
    new_tasks = [t for t in box['tasks'] if t['id'] not in seen]
    new_patches = [p for p in box['skillPatches'] if 'patch:' + p['id'] not in seen]
    s['ids'] = current
    s['down'] = False
    save_state(s)
    if not new_tasks and not new_patches:
        return
    lines = []
    n = len(new_tasks) + len(new_patches)
    lines.append(HEAD.format('【待我确认】新增 {} 项，当前共 {} 项'.format(n, len(current))))
    lines += ['', '---', '']
    for k, t in enumerate(new_tasks[:10], 1):
        lines.append('{}. [{}] {} · {} · {}'.format(k, t['short'], t['loop'], t['rule'], t['created']))
        lines.append('   ' + t['title'])
        if t['draft']:
            lines.append('   拟回复：' + t['draft'])
    if len(new_tasks) > 10:
        lines.append('……另有 {} 项任务'.format(len(new_tasks) - 10))
    if new_patches:
        lines.append('')
        lines.append('Skill 修改待审批 {} 项：'.format(len(new_patches)) + '、'.join(p['file'] for p in new_patches[:5]) + ('等' if len(new_patches) > 5 else ''))
    lines += ['', '可以直接回我：“批准 ' + (new_tasks[0]['short'] if new_tasks else 'XXXX') + '”“批准 XXXX 补充：…”“拒绝 XXXX”“XXXX 我已处理”，或到 OkLoop 工作台处理。', '', '', '---', '', FOOT]
    print('\n'.join(lines))


# ---- 原始采集事件：按时间线整理「我做了什么」----

DB = os.environ.get('OKLOOP_DB') or os.path.join(os.environ.get('OKLOOP_HOME') or os.path.expanduser('~/.okloop'), 'data.db')
# 第一条提示词以这些开头的 Agent 会话是程序发起的（OkLoop 自己的阶段运行、其他自动化），不算本人工作。
AUTO_PROMPTS = tuple(x for x in (os.environ.get('OKLOOP_AUTO_PROMPTS') or '{|You are running as|Run exactly|Look around').split('|') if x)
WRAPPERS = ('<', '# AGENTS.md', 'Another language model', '# Files mentioned')


def short(text, n):
    t = ' '.join((text or '').split())
    return t if len(t) <= n else t[:n] + '…'


def msg_text(text):
    """企信卡片、图片等 JSON 消息转成可读文字。"""
    t = (text or '').strip()
    if not t.startswith('{'):
        return t
    try:
        j = json.loads(t)
    except Exception:
        return t
    if 'Image' in j:
        return '[图片]'
    if 'File' in j or 'fileName' in j:
        return '[文件] ' + str(j.get('fileName') or j.get('name') or '')
    parts = []
    head = j.get('header') or {}
    if isinstance(head, dict) and head.get('title'):
        parts.append(str(head['title'].get('content') if isinstance(head['title'], dict) else head['title']))
    for e in j.get('elements') or []:
        if not isinstance(e, dict):
            continue
        if e.get('type') == 'I':
            parts.append('[图片]')
        elif isinstance(e.get('content'), str):
            parts.append(e['content'])
    for k in ('content', 'text', 'title'):
        if not parts and isinstance(j.get(k), str):
            parts.append(j[k])
    return ' '.join(parts) or '[卡片消息]'


NOISE_ACTIONS = ('Receive assistant reply', 'assistant_reply', 'start_context')


def hm(ms):
    return time.strftime('%H:%M', time.localtime(ms / 1000))


def prompt_text(text):
    t = text or ''
    if '## My request:' in t:
        t = t.split('## My request:', 1)[1]
    t = t.strip()
    if not t or t.startswith(WRAPPERS):
        return ''
    while '<image' in t and '</image>' in t:
        a = t.index('<image'); b = t.index('</image>', a) + 8
        t = (t[:a] + '[图片]' + t[b:]).strip()
    return t


_cwd = {}


def project(path):
    if path in _cwd:
        return _cwd[path]
    name = ''
    try:
        if '/.claude/projects/' in path:
            name = os.path.basename(os.path.dirname(path)).replace('-Users-' + os.environ.get('USER', ''), '~').replace('-', '/')
        else:
            with open(path) as f:
                head = json.loads(f.readline())
            name = (head.get('payload') or {}).get('cwd') or ''
    except Exception:
        pass
    home = os.path.expanduser('~')
    _cwd[path] = name.replace(home, '~') if name else ''
    return _cwd[path]


def work(start, end, per_session=15):
    import sqlite3
    from urllib.parse import urlparse
    if not os.path.exists(DB):
        raise OkLoopDown('找不到 ' + DB)
    db = sqlite3.connect('file:' + DB + '?mode=ro', uri=True)
    owners = {i: (str(o) if o not in (None, '') else '') for i, o in db.execute("SELECT id,json_extract(config_json,'$.ownerId') FROM datasources")}
    names = dict(db.execute('SELECT id,name FROM datasources'))
    rows = db.execute('SELECT datasource_id,event_type,title,content,occurred_at,raw_json FROM events WHERE occurred_at>=? AND occurred_at<? ORDER BY occurred_at', (start, end)).fetchall()
    chats, agents, pages, other = {}, {}, {}, {}
    for ds, typ, ttl, content, at, raw in rows:
        try:
            r = json.loads(raw or '{}')
        except Exception:
            r = {}
        src = names.get(ds) or ds
        if typ == 'message' and r.get('sessionId'):
            sid = r['sessionId']
            c = chats.setdefault(sid, {'source': src, 'session': sid, 'name': r.get('sessionName') or '', 'category': r.get('sessionCategory') or '',
                                       'first': at, 'last': at, 'mine': 0, 'others': 0, 'bot': 0, 'messages': []})
            c['last'] = at
            sender = str(r.get('senderId') if r.get('senderId') is not None else '')
            proxy = bool(r.get('tagFromLabel'))
            who = 'agent代发' if proxy else 'self' if owners.get(ds) and sender == owners[ds] else 'bot' if sender in ('', '0') else 'other'
            c['mine' if who == 'self' else 'bot' if who in ('bot', 'agent代发') else 'others'] += 1
            if len(c['messages']) < per_session:
                m = {'t': hm(at), 'who': who, 'text': short(msg_text(r.get('content') or content), 120)}
                if r.get('senderName'):
                    m['sender'] = r['senderName']
                c['messages'].append(m)
        elif typ == 'agent_message' and r.get('sessionId'):
            sid = r['sessionId']
            a = agents.setdefault(sid, {'product': r.get('product') or r.get('source') or src, 'project': project(r.get('path') or ''),
                                        'first': at, 'last': at, 'replies': 0, 'prompts': [], 'auto': None})
            a['last'] = at
            if r.get('role') == 'user':
                p = prompt_text(r.get('text'))
                if p:
                    if a['auto'] is None:
                        a['auto'] = p.startswith(AUTO_PROMPTS)
                    if len(a['prompts']) < per_session:
                        a['prompts'].append({'t': hm(at), 'text': short(p, 160)})
            else:
                a['replies'] += 1
        elif typ.startswith('browser'):
            u = r.get('url') or ''
            host = urlparse(u).netloc
            key = (host, r.get('title') or '')
            act = (r.get('semantic') or {}).get('label') or r.get('action') or typ
            if act in NOISE_ACTIONS:
                continue
            g = pages.setdefault(key, {'host': host, 'title': r.get('title') or '', 'first': at, 'last': at, 'steps': 0, 'actions': {}})
            g['last'] = at
            g['steps'] += 1
            g['actions'][act] = g['actions'].get(act, 0) + 1
        elif typ in ('cli_log', 'daemon_log'):
            continue
        else:
            o = other.setdefault(src, {'source': src, 'count': 0, 'items': []})
            o['count'] += 1
            if len(o['items']) < 30:
                o['items'].append({'t': hm(at), 'type': typ, 'title': short(ttl or content, 120)})
    # 会话关联的 OkLoop 任务：帮助识别对方是谁、事情最后怎么处理的
    if chats:
        marks = ','.join('?' * len(chats))
        for tid, content, st, sid in db.execute(
                "SELECT DISTINCT t.id,t.content,t.status,json_extract(e.raw_json,'$.sessionId') FROM task_events te JOIN tasks t ON t.id=te.task_id "
                "JOIN events e ON e.id=te.event_id WHERE json_extract(e.raw_json,'$.sessionId') IN (" + marks + ") ORDER BY t.created_at", list(chats)):
            lst = chats[sid].setdefault('tasks', [])
            if len(lst) < 5:
                lst.append({'short': tid[-4:], 'status': st, 'title': title(content)})
    db.close()

    human_chats = [c for c in chats.values() if c['mine'] or c['others']]
    bot_chats = [c for c in chats.values() if not (c['mine'] or c['others'])]
    for c in human_chats:
        c['time'] = hm(c['first']) + '-' + hm(c['last'])
    human_agents = [a for a in agents.values() if a['prompts'] and not a['auto']]
    auto_agents = {}
    for a in agents.values():
        if a['auto']:
            k = short(a['prompts'][0]['text'], 40)
            auto_agents[k] = auto_agents.get(k, 0) + 1
    for a in human_agents:
        a['time'] = hm(a['first']) + '-' + hm(a['last'])
    top_pages = sorted(pages.values(), key=lambda g: -g['steps'])[:25]
    for g in top_pages:
        g['time'] = hm(g['first']) + '-' + hm(g['last'])
        g['actions'] = dict(sorted(g['actions'].items(), key=lambda x: -x[1])[:4])
    strip = lambda xs: [{k: v for k, v in x.items() if k not in ('first', 'last', 'auto')} for x in sorted(xs, key=lambda x: x['first'])]
    tasks = window(start, end)
    activity = len(human_chats) + len(human_agents) + len(pages) + sum(o['count'] for o in other.values())
    return {
        'from': fmt(start), 'to': fmt(end),
        'note': 'chats/agentSessions/browserPages/otherSources 是原始采集素材，who=self 是本人发言；okloop 是 OkLoop 自动生成和处理的任务。',
        'chats': strip(human_chats),
        'agentSessions': strip(human_agents),
        'browserPages': strip(top_pages),
        'otherSources': list(other.values()),
        'ignored': {
            'botChats': [{'name': c['name'] or c['session'][:8], 'count': c['bot'], 'sample': c['messages'][0]['text'][:40] if c['messages'] else ''} for c in bot_chats],
            'automatedAgentSessions': auto_agents,
            'browserPageGroups': len(pages),
        },
        'okloop': tasks,
        'empty': activity == 0 and tasks['empty'],
    }


def win_args(argv):
    now = int(time.time() * 1000)
    if '--today' in argv:
        t = time.localtime()
        return int(time.mktime((t.tm_year, t.tm_mon, t.tm_mday, 0, 0, 0, 0, 0, -1)) * 1000), now
    if '--last-hour' in argv:
        end = int(time.time() // 3600 * 3600 * 1000)
        return end - 3600 * 1000, end
    h = float(argv[argv.index('--hours') + 1]) if '--hours' in argv else 1
    return now - int(h * 3600 * 1000), now


def main(argv):
    mode = argv[0] if argv else 'status'
    if mode == 'cli':
        sys.exit(subprocess.run(['node', OKLOOP, *argv[1:]]).returncode)
    try:
        if mode == 'notify':
            return notify()
        if mode == 'status':
            r = status()
        elif mode == 'inbox':
            r = inbox()
        elif mode in ('window', 'work'):
            start, end = win_args(argv)
            r = window(start, end) if mode == 'window' else work(start, end)
            if '--last-hour' in argv and r['empty']:
                print('EMPTY')
                return
        else:
            print(__doc__)
            return
    except OkLoopDown as e:
        print(json.dumps({'ok': False, 'error': 'OkLoop 不可用：' + str(e)}, ensure_ascii=False))
        sys.exit(1)
    print(json.dumps(r, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main(sys.argv[1:])
