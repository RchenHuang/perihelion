"""Read a single author page through the installed DouK. No media download or LLM call."""
import argparse
import asyncio
import contextlib
import json
import os
from pathlib import Path
import re
import sys

async def read_page(root, url, cursor):
    sys.path.insert(0, str(root)); os.chdir(root)
    from src.application import TikTokDownloader
    from src.application.main_server import APIServer
    from src.interface.account import Account
    async with TikTokDownloader() as app:
        app.config['Logger'] = 0
        app.config['Record'] = 0
        app.check_config(); await app.check_settings(False)
        engine = APIServer(app.parameter, app.database)
        engine.links.requester.max_retry = 0
        ids = await engine.links.run(url, 'user')
        if not isinstance(ids, list) or len(ids) != 1 or not re.fullmatch(r'[A-Za-z0-9_-]{10,200}', ids[0]):
            raise ValueError('未解析到单个作者主页，请复制完整的主页链接')
        sec = ids[0]
        api = Account(app.parameter, sec_user_id=sec, tab='post', pages=1, count=18, cursor=int(cursor))
        api.max_retry = 0
        data = await api.run(single_page=True)
        if not isinstance(data, list) or not data:
            raise ValueError('未读取到作品；请在原DouK核对登录、网络及作者访问权限，暂不能判定Cookie失效')
        items = []; seen = set(); author = ''
        for row in data:
            if not isinstance(row, dict): continue
            author = author or (row.get('author') or {}).get('nickname', '')
            vid = str(row.get('aweme_id', ''))
            if not re.fullmatch(r'\d{19}', vid) or vid in seen: continue
            seen.add(vid)
            duration = float((row.get('video') or {}).get('duration', 0)) / 1000
            items.append({'id': vid, 'title': str(row.get('desc', ''))[:500], 'url': 'https://www.douyin.com/video/' + vid, 'createdAt': row.get('create_time') or 0, 'durationSeconds': round(max(duration, 0), 2), 'isImagePost': bool(row.get('images')), 'pinned': bool(row.get('is_top'))})
        if not items: raise ValueError('本页没有可列出的作品')
        return {'author': str(author)[:200], 'profileUrl': 'https://www.douyin.com/user/' + sec, 'items': items[:30], 'hasMore': not api.finished, 'nextCursor': str(api.cursor)}

def main():
    p = argparse.ArgumentParser(); p.add_argument('--root', required=True); p.add_argument('--url', required=True); p.add_argument('--cursor', default='0'); args = p.parse_args()
    try:
        if not re.fullmatch(r'\d{1,20}', args.cursor): raise ValueError('作品分页位置无效')
        with open(os.devnull, 'w') as quiet, contextlib.redirect_stdout(quiet), contextlib.redirect_stderr(quiet):
            data = asyncio.run(asyncio.wait_for(read_page(Path(args.root).resolve(), args.url, args.cursor), 60))
        result = {'ok': True, **data}
    except ValueError as error: result = {'ok': False, 'error': str(error)}
    except TimeoutError: result = {'ok': False, 'error': '读取作者作品超时，请稍后重试'}
    except Exception: result = {'ok': False, 'error': 'DouK读取作者作品失败，请在原下载器核对登录、网络和版本'}
    print('OVERLAY_DOUK_RESULT:' + json.dumps(result, ensure_ascii=False)); return 0 if result['ok'] else 1
if __name__ == '__main__': raise SystemExit(main())
