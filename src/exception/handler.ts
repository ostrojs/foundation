declare var app: any, route: any;
import PageNotFoundException from '@ostro/contracts/http/pageNotFoundException';
import validationException from '@ostro/contracts/validation/validationException';
import TokenMismatchException from '@ostro/contracts/http/tokenMismatchException';
import FileNotFoundException from '@ostro/contracts/filesystem/fileNotFoundException';
import FileUploadException from '@ostro/contracts/filesystem/fileUploadException';
import JsonException from '@ostro/contracts/http/jsonException';
import Redirect from '@ostro/contracts/http/redirectResponse';
import Session from '@ostro/contracts/session/session';
import AuthenticationException from '@ostro/auth/authenticationException';
import AuthorizationException from '@ostro/contracts/auth/access/authorizationException';
import UnauthorizedException from '@ostro/contracts/permission/unauthorizedException';
import PermissionConfigNotFound from '@ostro/contracts/permission/permissionConfigNotFound';
import path from 'node:path';
import fs from 'node:fs';

function except<T extends Record<string, any>>(obj: T, keys: string[]): Partial<T> {
    const target: Partial<T> = {};
    for (const i in obj) {
        if (keys && keys.indexOf(i) >= 0) continue;
        if (!Object.prototype.hasOwnProperty.call(obj, i)) continue;
        target[i] = obj[i];
    }
    return target;
}

// Framework globals: app, route

interface ILogger {
    getConfig?(key?: string): any;
    error(message: any, context?: any): void;
    channel(name: string): ILogger;
    [key: string]: any;
}

/**
 * Class Handler.
 */
class Handler {
    public $dontReport: any[] = [
        validationException,
        JsonException,
        Redirect,
        TokenMismatchException
    ];

    public $dontFlash: string[] = [];


    #handle: any;
    #logger: ILogger | null = null;

    /**
     * Create a new instance.
     * @param handler - Exception handler instance
     */
    constructor(handler: Function | any) {
        this.#handle = handler;
        const appFn = typeof app === 'function' ? app : (typeof (global as { app?: (k?: string) => unknown }).app === 'function' ? (global as { app?: (k?: string) => unknown }).app! : null);
        this.#logger = appFn ? (appFn('logger') as ILogger) : null;
    }

    /**
     * handle method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $e - Error object
     */
    public handle(request: any, response: any, $e: Record<string, any> = {}): any {
        return this.render(request, response, $e);
    }

    /**
     * terminate method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $e - Error object
     */
    public terminate(request: any, response: any, $e: Record<string, any> = {}): void {
        this.report($e);
    }

    /**
     * render method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $e - Error object
     */
    public render(request: any, response: any, $e: Record<string, any> = {}): any {
        let result: any;
        if ($e instanceof PageNotFoundException) {
            result = this.pageNotFoundException(request, response, $e);
        } else if ($e instanceof validationException) {
            result = this.convertValidationExceptionToResponse(request, response, $e);
        } else if ($e instanceof TokenMismatchException) {
            result = this.tokenMismatchException(request, response, $e);
        } else if ($e instanceof AuthenticationException) {
            result = this.unauthenticated(request, response, $e);
        } else if ($e instanceof AuthorizationException || $e instanceof UnauthorizedException) {
            result = this.unauthorized(request, response, $e);
        } else if ($e instanceof PermissionConfigNotFound) {
            result = response.send({
                name: ($e as Error).name,
                message: ($e as Error).message
            }, ($e as { statusCode?: number }).statusCode || 500);
        } else if ($e instanceof Redirect) {
            result = this.redirect(response, $e);
        } else if ($e instanceof FileNotFoundException) {
            result = response.send({
                name: ($e as Error).name,
                message: ($e as Error).message
            }, ($e as { statusCode?: number }).statusCode);
        } else if ($e instanceof FileUploadException) {
            result = response.send({
                name: ($e as Error).name,
                message: ($e as Error).message
            }, ($e as { statusCode?: number }).statusCode);
        } else if ($e instanceof JsonException) {
            result = response.send({
                name: ($e as Error).name,
                message: ($e as Error).message,
                errors: ($e as { errors?: unknown }).errors
            }, ($e as { statusCode?: number }).statusCode);
        } else if (typeof ($e as Error).message === 'object') {
            result = this.#handle.render(
                request,
                response,
                $e
            );
        } else {
            result = this.#handle.render(
                request,
                response,
                $e
            );
        }
        this.report($e);
        return result;
    }

    /**
     * unauthenticated method.
     * @param $request - Request instance
     * @param $response - Response instance
     * @param $exception - Authentication exception
     */
    public unauthenticated($request: any, $response: any, $exception: any): any {
        return $request.expectsJson() ?
            $response.json({ 'message': $exception.message }, 401) :
            $response.redirect().to($exception.redirectTo() || route('login'));
    }

    /**
     * unauthorized method.
     * Override in app/exceptions/handler.ts to customize 403 / RBAC responses.
     * @param $request - Request instance
     * @param $response - Response instance
     * @param $exception - Authorization or Unauthorized exception
     */
    public unauthorized($request: any, $response: any, $exception: any): any {
        const status = $exception.statusCode || 403;
        const message = $exception.message || 'This action is unauthorized.';
        return $request.expectsJson?.() || $request.wantJson?.() || $request.ajax?.()
            ? $response.json({ message }, status)
            : this.#handle.render($request, $response, $exception);
    }

    /**
     * redirect method.
     * @param response - Response instance
     * @param $e - Redirect exception
     */
    public redirect(response: any, $e: any): void {
        response.with(...$e.getFlash()).withErrors(...$e.getErrors()).withInput($e.wantedInput()).redirect($e.getUrl());
    }

    /**
     * jsonException method.
     * @param response - Response instance
     * @param $e - Json exception
     */
    public jsonException(response: any, $e: any): void {

    }

    /**
     * send method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $e - Error object
     */
    public send(request: any, response: any, $e: Record<string, any> = {}): void {
        this.report($e);
        response.send($e);
    }

    /**
     * convertValidationExceptionToResponse method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $e - Validation exception
     */
    public convertValidationExceptionToResponse(request: any, response: any, $e: any): any {
        if ($e.response) {
            return $e.response;
        }

        return request.expectsJson() ?
            this.invalidJson(request, response, $e) :
            this.invalid(request, response, $e);
    }

    /**
     * invalidJson method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $exception - Validation exception
     */
    public invalidJson(request: any, response: any, $exception: any): any {
        return response.json({
            'message': $exception.getMessage(),
            'errors': $exception.getErrors(),
        }, $exception.status);
    }

    /**
     * invalid method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $exception - Validation exception
     */
    public invalid(request: any, response: any, $exception: any): void {
        if (request.session instanceof Session) {
            response.withInput(except(request.input(), this.$dontFlash))
                .withErrors($exception.all());
        }
        response.redirect($exception.redirectTo || 'back');
    }

    /**
     * tokenMismatchException method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $e - Token mismatch exception
     */
    public tokenMismatchException(request: any, response: any, $e: any): any {
        if (response?.headersSent || response?.writableEnded) {
            return;
        }
        if (request.wantJson() || request.ajax()) {
            return response.send({
                name: ($e as Error).name || 'Token mismatch exception',
                errors: ($e as { errors?: unknown }).errors || {},
                message: ($e as Error).message || 'Page Expired'
            }, (($e as { statusCode?: number }).statusCode || 403));
        } else {
            let data: string;
            try {
                data = fs.readFileSync(path.join(__dirname, 'template/errors/403'), {
                    encoding: 'utf8'
                });
            } catch {
                data = 'Page Expired';
            }
            return response.send(data, ($e as { statusCode?: number }).statusCode || 403);
        }
    }

    /**
     * pageNotFoundException method.
     * @param request - Request instance
     * @param response - Response instance
     * @param $e - Page not found exception
     */
    public pageNotFoundException(request: any, response: any, $e: any): any {
        if (response?.headersSent || response?.writableEnded) {
            return;
        }
        let data: string;
        try {
            data = fs.readFileSync(path.join(__dirname, 'template/errors/404'), {
                encoding: 'utf8'
            });
        } catch {
            data = 'Not Found';
        }
        return response.send(data, ($e as { statusCode?: number }).statusCode || 404);
    }

    /**
     * report method.
     * @param $e - Error object
     */
    public report($e: any): void {
        if (!this.$dontReport.find((clazz: any) => $e instanceof clazz)) {
            if (this.#logger && !this.#logger.getConfig?.('ignore_exceptions')) {
                if ($e && typeof $e === 'object') {
                    if (typeof $e.stack === 'string') {
                        $e.capture = $e.stack.split('\n    at ');
                    }
                }
                this.#logger.error($e);
            }
        }
    }

    /**
     * renderForConsole method.
     * @param $e - Error object
     */
    public renderForConsole($e: any): void {
        if (this.#logger) {
            this.#logger.channel('console').error($e);
        }
    }
}

export default Handler;
