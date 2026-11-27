"""Reuse the user's installed DouK parser/downloader. No API server or global settings edits."""
import argparse
import asyncio
import contextlib
import io
import json
import os
from pathlib import Path
import sys


def imports(root):
    sys.path.insert(0, str(root))
    os.chdir(root)
    from src.application import TikTokDownloader
    from src.application.main_server import APIServer
    from src.models import Detail
    return TikTokDownloader, APIServer, Detail


async def download(root, url, output):
    TikTokDownloader, APIServer, Detail = imports(root)
    async with TikTokDownloader() as app:
        app.config["Logger"] = 0
        app.check_config()
        await app.check_settings(False)
        engine = APIServer(app.parameter, app.database)
        ids = await engine.links.run(url)
        if not isinstance(ids, list) or len(ids) != 1:
            raise ValueError("未解析到单条视频，请检查作品链接，并在DouK中更新登录状态")
        response = await engine.handle_detail(Detail(detail_id=ids[0]))
        data = response.data
        if not isinstance(data, dict) or not data.get('downloads'):
            raise ValueError("DouK未返回可下载视频，请先在原下载器核对链接和Cookie")
        # Overrides affect only this child process; retain the user's settings and download history.
        d = engine.downloader
        output.mkdir(parents=True, exist_ok=True)
        d.root = output
        d.folder_name = 'media'
        d.folder_mode = False
        d.music = d.static_cover = d.dynamic_cover = False
        d.download = True
        d.max_size = 512 * 1024 * 1024
        d.max_retry = 0
        d.client.timeout = (15, 540)
        d.WRITE_BUFFER_SIZE = 2 * 1024 * 1024
        d.cache = output / 'cache'
        d.cache.mkdir(exist_ok=True)
        d.recorder.switch = False
        await d.run([data], 'detail')
        files = [p for p in (output / 'media').glob('*.mp4') if p.is_file() and p.stat().st_size > 0]
        if len(files) != 1:
            raise ValueError("DouK未交付完整视频，请在原下载器检查登录、网络或作品类型")
        p = files[0].resolve()
        if not p.is_relative_to(output.resolve()) or p.stat().st_size > 512 * 1024 * 1024:
            raise ValueError("下载结果超出素材范围或512MB限制")
        return {'path': str(p), 'title': str(data.get('desc', '参考口播'))[:200], 'author': str(data.get('nickname', ''))[:200], 'sourceUrl': 'https://www.douyin.com/video/' + ids[0]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', required=True)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--url')
    parser.add_argument('--output')
    args = parser.parse_args()
    root = Path(args.root).resolve()
    # Vendor output may contain private configuration. Never forward its raw logs to the UI/model.
    try:
        log = io.StringIO()
        with contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
            if args.check:
                imports(root)
                result = {'ok': True, 'message': '已找到DouK Python依赖与解析/下载接口'}
            else:
                if not args.url or not args.output:
                    raise ValueError('缺少作品链接或输出目录')
                result = {'ok': True, **asyncio.run(download(root, args.url, Path(args.output).resolve()))}
    except ValueError as error:
        message = '视频传输超时，已完成缓存保留，可重试续传' if 'curl: (28)' in log.getvalue() else str(error)
        result = {'ok': False, 'error': message}
    except (ImportError, ModuleNotFoundError):
        result = {'ok': False, 'error': 'DouK Python依赖尚未就绪，请先在原下载器完成安装'}
    except Exception:
        result = {'ok': False, 'error': 'DouK解析或下载失败，请在原下载器核对登录、网络和版本；原素材未修改'}
    print('OVERLAY_DOUK_RESULT:' + json.dumps(result, ensure_ascii=False))
    return 0 if result.get('ok') else 1


if __name__ == '__main__':
    raise SystemExit(main())
