import { readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import { describe, expect, test } from "vitest"

type HandlerContract = {
  name: string
  resultName: string
  countName: "approvedCount" | "rejectedCount"
  positiveVariant: "success" | "info"
  mustReportCount: boolean
}

function loadComponent(relativePath: string) {
  const absolutePath = path.resolve(process.cwd(), relativePath)
  const sourceFile = ts.createSourceFile(
    absolutePath,
    readFileSync(absolutePath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const component = sourceFile.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) &&
      statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true &&
      statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword) === true,
  )
  if (!component?.body) throw new Error(`Default component not found: ${relativePath}`)
  return { sourceFile, body: component.body }
}

function findHandler(body: ts.Block, name: string): ts.FunctionDeclaration {
  const handler = body.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === name,
  )
  if (!handler?.body) throw new Error(`Handler not found: ${name}`)
  return handler
}

function propertyPath(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text
  if (!ts.isPropertyAccessExpression(expression)) return undefined
  const parent = propertyPath(expression.expression)
  return parent ? `${parent}.${expression.name.text}` : undefined
}

function containsPositiveCountGuard(
  node: ts.Node,
  resultName: string,
  countName: string,
): boolean {
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.GreaterThanToken &&
    propertyPath(node.left) === `${resultName}.data.${countName}` &&
    ts.isNumericLiteral(node.right) &&
    node.right.text === "0"
  ) {
    return true
  }
  let found = false
  ts.forEachChild(node, (child) => {
    if (!found && containsPositiveCountGuard(child, resultName, countName)) found = true
  })
  return found
}

function findPositiveIf(
  body: ts.Block,
  resultName: string,
  countName: string,
): ts.IfStatement | undefined {
  let found: ts.IfStatement | undefined
  const visit = (node: ts.Node) => {
    if (
      !found &&
      ts.isIfStatement(node) &&
      containsPositiveCountGuard(node.expression, resultName, countName)
    ) {
      found = node
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(body)
  return found
}

function collectToastCalls(node: ts.Node): ts.CallExpression[] {
  const calls: ts.CallExpression[] = []
  const visit = (candidate: ts.Node) => {
    if (
      ts.isCallExpression(candidate) &&
      ts.isIdentifier(candidate.expression) &&
      candidate.expression.text === "toast"
    ) {
      calls.push(candidate)
    }
    ts.forEachChild(candidate, visit)
  }
  visit(node)
  return calls
}

function isString(expression: ts.Expression | undefined, value: string): boolean {
  return Boolean(expression && ts.isStringLiteral(expression) && expression.text === value)
}

function expressionContainsPath(node: ts.Node, wanted: string): boolean {
  if (ts.isExpression(node) && propertyPath(node) === wanted) return true
  let found = false
  ts.forEachChild(node, (child) => {
    if (!found && expressionContainsPath(child, wanted)) found = true
  })
  return found
}

function assertHandlerContract(
  body: ts.Block,
  contract: HandlerContract,
) {
  const handler = findHandler(body, contract.name)
  const positiveIf = findPositiveIf(handler.body!, contract.resultName, contract.countName)
  expect(positiveIf, `${contract.name}: actual count > 0 guard`).toBeDefined()
  if (!positiveIf) return

  const positiveToasts = collectToastCalls(positiveIf.thenStatement)
  expect(
    positiveToasts.some((call) => isString(call.arguments[1], contract.positiveVariant)),
    `${contract.name}: positive toast variant`,
  ).toBe(true)
  if (contract.mustReportCount) {
    expect(
      positiveToasts.some((call) =>
        Boolean(
          call.arguments[0] &&
          expressionContainsPath(
            call.arguments[0],
            `${contract.resultName}.data.${contract.countName}`,
          ),
        ),
      ),
      `${contract.name}: reports actual count`,
    ).toBe(true)
  }

  expect(positiveIf.elseStatement, `${contract.name}: zero-count branch`).toBeDefined()
  if (!positiveIf.elseStatement) return
  const zeroToasts = collectToastCalls(positiveIf.elseStatement)
  expect(
    zeroToasts.some(
      (call) =>
        isString(call.arguments[0], "すでに処理済みです") &&
        isString(call.arguments[1], "danger"),
    ),
    `${contract.name}: zero-count danger toast`,
  ).toBe(true)
}

function countRefreshCalls(body: ts.Block): number {
  let count = 0
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "refreshAfterMutation"
    ) {
      count += 1
    }
    ts.forEachChild(node, visit)
  }
  visit(body)
  return count
}

describe("point approval feedback contracts", () => {
  test("shop handlersは実更新件数だけを成功表示し0件をdangerにする", () => {
    const { body } = loadComponent("src/app/(shop)/shop/point-approvals/page.tsx")

    assertHandlerContract(body, {
      name: "runApprove",
      resultName: "res",
      countName: "approvedCount",
      positiveVariant: "success",
      mustReportCount: true,
    })
    assertHandlerContract(body, {
      name: "runReject",
      resultName: "res",
      countName: "rejectedCount",
      positiveVariant: "info",
      mustReportCount: true,
    })

    for (const name of ["runApprove", "runReject"]) {
      const handler = findHandler(body, name)
      const successToasts = collectToastCalls(handler.body!).filter((call) =>
        isString(call.arguments[1], "success") || isString(call.arguments[1], "info"),
      )
      expect(
        successToasts.some((call) =>
          Boolean(call.arguments[0] && expressionContainsPath(call.arguments[0], "ids.size")),
        ),
        `${name}: requested count must not be reported as success`,
      ).toBe(false)
    }
  })

  test("adminの3 handlersも実更新件数をguardし0件でrefreshしない", () => {
    const { body } = loadComponent("src/app/(admin)/admin/point-approvals/page.tsx")

    assertHandlerContract(body, {
      name: "handleBulkApprove",
      resultName: "result",
      countName: "approvedCount",
      positiveVariant: "success",
      mustReportCount: true,
    })
    assertHandlerContract(body, {
      name: "handleSingleApprove",
      resultName: "result",
      countName: "approvedCount",
      positiveVariant: "success",
      mustReportCount: false,
    })
    assertHandlerContract(body, {
      name: "handleRejectSubmit",
      resultName: "result",
      countName: "rejectedCount",
      positiveVariant: "info",
      mustReportCount: false,
    })

    expect(countRefreshCalls(body)).toBe(3)
  })
})
