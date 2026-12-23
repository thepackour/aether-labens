package world

import (
	"context"
	"errors"
	"time"
)

// ErrBusy 는 큐가 제한 시간 안에 명령을 처리하지 못했을 때다.
var ErrBusy = errors.New("world queue busy")

// Queue 는 월드를 읽고 바꾸는 모든 명령을 하나의 고루틴에서 순서대로 처리한다.
// 동시에 여러 이동 요청이 들어와도 결과가 엇갈리지 않게 하는 동시성 제어의 핵심이다.
type Queue struct {
	commands chan func()
	timeout  time.Duration
	done     chan struct{}
}

func NewQueue() *Queue {
	q := &Queue{commands: make(chan func(), 1024), timeout: 5 * time.Second, done: make(chan struct{})}
	go q.loop()
	return q
}

func (q *Queue) loop() {
	for {
		select {
		case cmd := <-q.commands:
			cmd()
		case <-q.done:
			return
		}
	}
}

// Run 은 명령을 큐에서 실행하고 끝날 때까지 기다린다.
func (q *Queue) Run(fn func() error) error {
	ctx, cancel := context.WithTimeout(context.Background(), q.timeout)
	defer cancel()
	result := make(chan error, 1)
	select {
	case q.commands <- func() { result <- runSafely(fn) }:
	case <-ctx.Done():
		return ErrBusy
	}
	select {
	case err := <-result:
		return err
	case <-ctx.Done():
		return ErrBusy
	}
}

// Submit 은 결과를 기다리지 않고 큐 뒤에 붙인다.
func (q *Queue) Submit(fn func()) {
	go func() {
		select {
		case q.commands <- func() { _ = runSafely(func() error { fn(); return nil }) }:
		case <-q.done:
		}
	}()
}

func (q *Queue) Close() { close(q.done) }

func runSafely(fn func() error) (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = panicError{r}
		}
	}()
	return fn()
}

type panicError struct{ v any }

func (p panicError) Error() string { return "panic in world queue" }
