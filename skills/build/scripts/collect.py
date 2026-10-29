#!/usr/bin/env python3
"""Collect sanitized Build platform metadata and logs. Read-only cloud operations."""
from __future__ import annotations
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlsplit, urlunsplit
import bld

SECRET_KEYS = re.compile(r'token|password|secret|credential|authorization|cookie|config.?vars?|private.?key', re.I)
ANSI = re.compile(r'\x1b\[[0-9;]*[A-Za-z]')

def scrub(value: str) -> str:
    value = ANSI.sub('', value)
    def url(match):
        raw = match.group(0)
        try:
            parsed = urlsplit(raw)
            if parsed.scheme.lower() not in {'http', 'https'}:
                return '[service URL redacted]'
            host = parsed.netloc.rsplit('@', 1)[-1]
            return urlunsplit((parsed.scheme, host, parsed.path, '[query redacted]' if parsed.query else '', '[fragment redacted]' if parsed.fragment else ''))
        except ValueError:
            return '[URL redacted]'
    value = re.sub(r'\b[a-z][a-z0-9+.-]*://[^\s<>"\']+', url, value, flags=re.I)
    value = re.sub(r'(Authorization\s*:\s*(?:Bearer|Basic)\s+)\S+', r'\1[redacted]', value, flags=re.I)
    value = re.sub(r'((?:[\w-]*(?:TOKEN|PASSWORD|SECRET|API_KEY|[A-Z][A-Z0-9_]*_URL)[\w-]*)["\']?\s*[:=]\s*)(?:"[^"\n]*"|\'[^\'\n]*\'|[^\s,;]+)', r'\1[redacted]', value, flags=re.I)
    return value

def clean(value):
    if isinstance(value, dict):
        result = {}
        for key, item in value.items():
            if SECRET_KEYS.search(key) or key == 'user':
                continue
            if key == 'source_blob':
                result[key] = {k:scrub(str(v)) for k,v in item.items() if k in ['version','version_description']} if isinstance(item,dict) else None
            else:
                result[key] = clean(item)
        return result
    if isinstance(value, list):
        return [clean(item) for item in value]
    return scrub(value) if isinstance(value, str) else value

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--expected-commit')
    args = parser.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,99}', args.app):
        parser.error('Invalid app name or ID.')
    base = bld.cli_command(Path.cwd())
    version = subprocess.run([*base,'--version'], capture_output=True, text=True, timeout=30)
    specs = {'app':['apps:info','-j'], 'builds':['builds:list','-j'],
             'deployments':['deployments:list','-j'], 'domains':['domains','-j'],
             'processes':['ps'], 'build_logs':['logs','--source','build','--count','100'],
             'runtime_logs':['logs','--source','app','--process','web','--count','50'],
             'general_logs':['logs','--source','app','--count','50']}
    def collect(pair):
        label, command = pair
        try:
            p = subprocess.run([*base,*command,'-a',args.app], capture_output=True, text=True, timeout=45)
            result = {'exit_code':p.returncode}
            if '-j' in command and p.returncode == 0:
                try:
                    result['data'] = clean(json.loads(p.stdout))
                except json.JSONDecodeError:
                    result['error'] = 'CLI returned non-JSON output.'
                    result['output'] = scrub(p.stdout + p.stderr)
            else:
                result['output'] = scrub(p.stdout + p.stderr)
            return label, result
        except (subprocess.TimeoutExpired, OSError) as error:
            return label, {'error':scrub(str(error))}
    with ThreadPoolExecutor(max_workers=3) as pool:
        collected = dict(pool.map(collect, specs.items()))
    evidence = {'app_name':args.app, 'cli_version':scrub(version.stdout.strip()), 'collected_at':datetime.now(timezone.utc).isoformat(), 'expected_commit':args.expected_commit, 'cli':collected}
    builds = collected.get('builds', {}).get('data', [])
    releases = collected.get('deployments', {}).get('data', [])
    if not isinstance(builds, list): builds = []
    if not isinstance(releases, list): releases = []
    matching = [x for x in builds if not args.expected_commit or (x.get('source_blob') or {}).get('version') == args.expected_commit]
    evidence['summary'] = {'matching_build':{k:v for k,v in matching[0].items() if k in ['id','state','created_at']} if matching else None,
                           'latest_release':{k:v for k,v in releases[0].items() if k in ['id','state','current','version']} if releases else None,
                           'current_releases':[{k:v for k,v in x.items() if k in ['id','state','current','version']} for x in releases if x.get('current')],
                           'metadata_errors':[k for k in ['app','builds','deployments','domains'] if collected[k].get('exit_code') != 0 or 'error' in collected[k]]}
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output/'platform.json').write_text(json.dumps(evidence, indent=2)+'\n')
    for label in ['build_logs','runtime_logs','general_logs','processes']:
        text = collected[label].get('output', collected[label].get('error', ''))
        (args.output/(label+'.txt')).write_text(text or '[No lines returned.]\n')
    print(json.dumps({'evidence':str(args.output/'platform.json'), **evidence['summary']}, indent=2))
    return 1 if evidence['summary']['metadata_errors'] else 0

if __name__ == '__main__':
    raise SystemExit(main())
