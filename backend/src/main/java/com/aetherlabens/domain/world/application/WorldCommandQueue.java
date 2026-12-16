package com.aetherlabens.domain.world.application;

import com.aetherlabens.global.error.ErrorCode;
import com.aetherlabens.global.error.GameException;
import jakarta.annotation.PreDestroy;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.stereotype.Component;

/**
 * 월드를 바꾸는 모든 명령을 하나의 큐(단일 스레드)에서 순서대로 처리한다.
 * 동시에 여러 이동 요청이 들어와도 결과가 엇갈리지 않게 하는 동시성 제어의 핵심이다.
 */
@Component
public class WorldCommandQueue {

    private static final long TIMEOUT_SECONDS = 5;

    private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "world-command-queue");
        thread.setDaemon(true);
        return thread;
    });

    public <T> T execute(Callable<T> command) {
        Future<T> future = executor.submit(command);
        try {
            return future.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            Throwable cause = e.getCause();
            if (cause instanceof RuntimeException runtime) {
                throw runtime;
            }
            throw new IllegalStateException(cause);
        } catch (TimeoutException e) {
            future.cancel(true);
            throw new GameException(ErrorCode.WORLD_BUSY);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GameException(ErrorCode.WORLD_BUSY);
        }
    }

    public void run(Runnable command) {
        execute(() -> {
            command.run();
            return null;
        });
    }

    /** 결과를 기다리지 않고 큐 뒤에 붙인다. */
    public void submit(Runnable command) {
        executor.execute(command);
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}
