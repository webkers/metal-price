#!/bin/bash

echo "개발 서버 시작 중..."
cd /Users/moakim/project/metal-price

# 백그라운드에서 개발 서버 시작
npm run dev &
DEV_PID=$!

echo "서버 로딩 대기 중 (10초)..."
sleep 10

echo "Playwright로 캡처 실행 중..."
node capture_admin_items.js

echo "개발 서버 종료 중..."
kill $DEV_PID

echo "완료!"