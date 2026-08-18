import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const REPO_ROOT = path.resolve(process.cwd());

const pages = {
  campaigns: {
    path: "src/app/(admin)/admin/campaigns/page.tsx",
    component: "AdminCampaignsPage",
    effects: [
      {
        callsAfterGuard: ["loadData"],
        dependencies: ["isAdmin"],
        helperCalls: {
          loadData: ["getCampaigns", "getRooms", "getAdminRateOptions"],
        },
      },
      {
        callsAfterGuard: ["syncFromMockStore"],
        dependencies: ["isAdmin", "localMode", "state"],
      },
      {
        callsAfterGuard: ["setRuleRateLabels"],
        dependencies: ["availableRuleRates", "isAdmin"],
      },
    ],
  },
  exchangeRates: {
    path: "src/app/(admin)/admin/exchange-rates/page.tsx",
    component: "AdminExchangeRatesPage",
    effects: [
      {
        callsAfterGuard: ["loadData"],
        dependencies: ["isAdmin"],
        helperCalls: {
          loadData: ["getExchangeRates", "getCountries"],
        },
      },
    ],
  },
  roomPointSettings: {
    path: "src/app/(admin)/admin/room-point-settings/page.tsx",
    component: "RoomPointSettingsPage",
    effects: [
      {
        callsAfterGuard: ["loadData"],
        dependencies: ["isAdmin", "loadData"],
        helperCalls: {
          loadData: ["getRooms", "getCampaigns"],
        },
      },
    ],
  },
  promotions: {
    path: "src/app/(admin)/admin/promotions/page.tsx",
    component: "AdminPromotionsPage",
    effects: [],
  },
} as const;

type EffectExpectation = {
  callsAfterGuard: readonly string[];
  dependencies: readonly string[];
  helperCalls?: Readonly<Record<string, readonly string[]>>;
};

function parseSource(relativePath: string): ts.SourceFile {
  const absolutePath = path.join(REPO_ROOT, relativePath);
  return ts.createSourceFile(
    absolutePath,
    readFileSync(absolutePath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

function parseFixture(sourceText: string): ts.SourceFile {
  return ts.createSourceFile(
    "mutation-fixture.tsx",
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

function descendants<T extends ts.Node>(
  root: ts.Node,
  predicate: (node: ts.Node) => node is T,
): T[] {
  const matches: T[] = [];
  const visit = (node: ts.Node) => {
    if (predicate(node)) matches.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return matches;
}

function componentBody(
  source: ts.SourceFile,
  componentName: string,
): ts.Block {
  const component = source.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === componentName,
  );
  expect(component, `${componentName} must be a function declaration`).toBeDefined();
  expect(component?.body, `${componentName} must have a body`).toBeDefined();
  return component!.body!;
}

function calledIdentifier(call: ts.CallExpression): string | undefined {
  return ts.isIdentifier(call.expression) ? call.expression.text : undefined;
}

function hookCalls(node: ts.Node): ts.CallExpression[] {
  return descendants(node, ts.isCallExpression).filter((call) =>
    /^use[A-Z0-9]/.test(calledIdentifier(call) ?? ""),
  );
}

function topLevelHookStatement(
  call: ts.CallExpression,
  body: ts.Block,
): ts.Statement | undefined {
  if (ts.isExpressionStatement(call.parent) && call.parent.parent === body) {
    return call.parent;
  }

  if (
    ts.isVariableDeclaration(call.parent) &&
    call.parent.initializer === call &&
    ts.isVariableDeclarationList(call.parent.parent) &&
    ts.isVariableStatement(call.parent.parent.parent) &&
    call.parent.parent.parent.parent === body
  ) {
    return call.parent.parent.parent;
  }

  return undefined;
}

function isExactNonAdminRoleReturn(statement: ts.Statement): boolean {
  if (
    !ts.isIfStatement(statement) ||
    statement.elseStatement !== undefined ||
    !ts.isReturnStatement(statement.thenStatement) ||
    statement.thenStatement.expression?.kind !== ts.SyntaxKind.NullKeyword
  ) {
    return false;
  }

  const condition = statement.expression;
  return (
    ts.isPrefixUnaryExpression(condition) &&
    condition.operator === ts.SyntaxKind.ExclamationToken &&
    ts.isIdentifier(condition.operand) &&
    condition.operand.text === "isAdmin"
  );
}

function roleReturnIndex(body: ts.Block): number {
  return body.statements.findIndex(isExactNonAdminRoleReturn);
}

function isStateAuthRole(node: ts.Expression): boolean {
  return (
    ts.isPropertyAccessExpression(node) &&
    node.name.text === "role" &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "auth" &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === "state"
  );
}

function isAdminDeclarationIndex(body: ts.Block): number {
  return body.statements.findIndex(
    (statement) =>
      ts.isVariableStatement(statement) &&
      statement.declarationList.declarations.some(
        (declaration) =>
          ts.isIdentifier(declaration.name) &&
          declaration.name.text === "isAdmin" &&
          declaration.initializer !== undefined &&
          ts.isBinaryExpression(declaration.initializer) &&
          declaration.initializer.operatorToken.kind ===
            ts.SyntaxKind.EqualsEqualsEqualsToken &&
          isStateAuthRole(declaration.initializer.left) &&
          ts.isStringLiteral(declaration.initializer.right) &&
          declaration.initializer.right.text === "admin",
      ),
  );
}

function componentInvariantErrors(body: ts.Block): string[] {
  const errors: string[] = [];
  const hooks = hookCalls(body);
  const hookStatements = hooks.map((call) => topLevelHookStatement(call, body));
  const hookStatementIndexes = hookStatements.flatMap((statement) =>
    statement ? [body.statements.indexOf(statement)] : [],
  );
  const roleIndex = roleReturnIndex(body);
  const adminIndex = isAdminDeclarationIndex(body);

  if (hooks.length === 0) errors.push("component must declare Hooks");
  if (hookStatements.some((statement) => statement === undefined)) {
    errors.push("every Hook must be an unconditional component-level statement");
  }
  if (adminIndex < 0) {
    errors.push('isAdmin must equal state.auth.role === "admin"');
  }
  if (roleIndex < 0) {
    errors.push("component must use if (!isAdmin) return null");
  } else if (roleIndex <= adminIndex) {
    errors.push("component must preserve the non-admin null render after isAdmin");
  }
  if (
    hookStatementIndexes.length > 0 &&
    roleIndex <= Math.max(...hookStatementIndexes)
  ) {
    errors.push("role return must execute after the component's final Hook");
  }

  return errors;
}

function expectRoleReturnAfterFinalHook(
  relativePath: string,
  componentName: string,
) {
  const body = componentBody(parseSource(relativePath), componentName);
  expect(componentInvariantErrors(body)).toEqual([]);
}

function topLevelEffects(body: ts.Block): ts.CallExpression[] {
  return body.statements.flatMap((statement) => {
    if (!ts.isExpressionStatement(statement)) return [];
    const expression = statement.expression;
    if (!ts.isCallExpression(expression)) return [];
    return calledIdentifier(expression) === "useEffect" ? [expression] : [];
  });
}

function isNonAdminGuard(statement: ts.Statement): boolean {
  if (!ts.isIfStatement(statement)) return false;
  const condition = statement.expression;
  return (
    ts.isPrefixUnaryExpression(condition) &&
    condition.operator === ts.SyntaxKind.ExclamationToken &&
    ts.isIdentifier(condition.operand) &&
    condition.operand.text === "isAdmin" &&
    (ts.isReturnStatement(statement.thenStatement)
      ? statement.thenStatement.expression === undefined
      : ts.isBlock(statement.thenStatement) &&
        statement.thenStatement.statements.length === 1 &&
        ts.isReturnStatement(statement.thenStatement.statements[0]) &&
        statement.thenStatement.statements[0].expression === undefined)
  );
}

function dependencyNames(effect: ts.CallExpression): string[] {
  const dependencies = effect.arguments[1];
  if (!dependencies || !ts.isArrayLiteralExpression(dependencies)) return [];
  return dependencies.elements.map((element) => element.getText());
}

function calledNames(node: ts.Node): string[] {
  return descendants(node, ts.isCallExpression).flatMap((call) => {
    const name = calledIdentifier(call);
    return name ? [name] : [];
  });
}

function callableImplementation(
  body: ts.Block,
  name: string,
): ts.Node | undefined {
  for (const statement of body.statements) {
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === name &&
      statement.body
    ) {
      return statement.body;
    }
    if (!ts.isVariableStatement(statement)) continue;
    const declaration = statement.declarationList.declarations.find(
      (candidate) => ts.isIdentifier(candidate.name) && candidate.name.text === name,
    );
    if (declaration?.initializer) return declaration.initializer;
  }
  return undefined;
}

function guardedEffectErrors(
  body: ts.Block,
  expectations: readonly EffectExpectation[],
): string[] {
  const errors: string[] = [];
  const effects = topLevelEffects(body);

  if (effects.length !== expectations.length) {
    errors.push(`expected ${expectations.length} effects, received ${effects.length}`);
  }

  for (const [index, effect] of effects.entries()) {
    const expectation = expectations[index];
    const callback = effect.arguments[0];
    if (
      !callback ||
      (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) ||
      !ts.isBlock(callback.body)
    ) {
      errors.push(`effect ${index + 1} must use a block callback`);
      continue;
    }
    if (
      !callback.body.statements[0] ||
      !isNonAdminGuard(callback.body.statements[0])
    ) {
      errors.push(`effect ${index + 1} must start with a non-admin guard`);
    }

    const guardEnd = callback.body.statements[0]?.end ?? callback.body.pos;
    const callsAfterGuard = descendants(callback.body, ts.isCallExpression)
      .filter((call) => call.pos >= guardEnd)
      .flatMap((call) => {
        const name = calledIdentifier(call);
        return name ? [name] : [];
      });
    for (const expectedCall of expectation?.callsAfterGuard ?? []) {
      if (!callsAfterGuard.includes(expectedCall)) {
        errors.push(`effect ${index + 1} must call ${expectedCall} after its guard`);
      }
    }

    for (const dependency of expectation?.dependencies ?? []) {
      if (!dependencyNames(effect).includes(dependency)) {
        errors.push(`effect ${index + 1} must depend on ${dependency}`);
      }
    }

    for (const [helperName, expectedCalls] of Object.entries(
      expectation?.helperCalls ?? {},
    )) {
      const implementation = callableImplementation(body, helperName);
      if (!implementation) {
        errors.push(`effect ${index + 1} helper ${helperName} must exist`);
        continue;
      }
      const helperCallNames = calledNames(implementation);
      for (const expectedCall of expectedCalls) {
        if (!helperCallNames.includes(expectedCall)) {
          errors.push(`${helperName} must call ${expectedCall}`);
        }
      }
    }
  }

  return errors;
}

function expectGuardedEffects(
  relativePath: string,
  componentName: string,
  expectations: readonly EffectExpectation[],
) {
  const body = componentBody(parseSource(relativePath), componentName);
  expect(guardedEffectErrors(body, expectations)).toEqual([]);
}

test("TC-ADM-HOOK-01-A: campaigns role return appears after its final Hook", () => {
  expectRoleReturnAfterFinalHook(pages.campaigns.path, pages.campaigns.component);
});

test("TC-ADM-HOOK-01-B: campaigns effects stop before admin data synchronization", () => {
  expectGuardedEffects(
    pages.campaigns.path,
    pages.campaigns.component,
    pages.campaigns.effects,
  );
});

test("TC-ADM-HOOK-02-A: exchange rates role return appears after its final Hook", () => {
  expectRoleReturnAfterFinalHook(
    pages.exchangeRates.path,
    pages.exchangeRates.component,
  );
});

test("TC-ADM-HOOK-02-B: exchange rates effect stops before its admin data load", () => {
  expectGuardedEffects(
    pages.exchangeRates.path,
    pages.exchangeRates.component,
    pages.exchangeRates.effects,
  );
});

test("TC-ADM-HOOK-03-A: room point settings role return appears after its final Hook", () => {
  expectRoleReturnAfterFinalHook(
    pages.roomPointSettings.path,
    pages.roomPointSettings.component,
  );
});

test("TC-ADM-HOOK-03-B: room point settings effect stops before its admin data load", () => {
  expectGuardedEffects(
    pages.roomPointSettings.path,
    pages.roomPointSettings.component,
    pages.roomPointSettings.effects,
  );
});

test("TC-ADM-HOOK-04-A: promotions role return appears after its final Hook", () => {
  expectRoleReturnAfterFinalHook(pages.promotions.path, pages.promotions.component);
});

test("TC-ADM-HOOK-04-B: promotions has no Hook after the role return or admin data fetch", () => {
  const source = parseSource(pages.promotions.path);
  const body = componentBody(source, pages.promotions.component);
  const roleIndex = roleReturnIndex(body);

  expect(roleIndex).toBeGreaterThanOrEqual(0);
  expect(
    body.statements.slice(roleIndex + 1).flatMap(hookCalls),
    "promotions must not declare a Hook after the role return",
  ).toHaveLength(0);
  expect(topLevelEffects(body), "promotions has no admin data effect to guard").toHaveLength(0);
  expect(
    source.statements.filter(
      (statement): statement is ts.ImportDeclaration =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text.startsWith("@/lib/actions/"),
    ),
    "promotions must not add an admin Action data source",
  ).toHaveLength(0);
});

test("TC-ADM-HOOK-MUT-01: reversed isAdmin comparison is rejected", () => {
  const body = componentBody(
    parseFixture(`
      function Fixture() {
        const { state } = useMockStore();
        const isAdmin = state.auth.role !== "admin";
        const [value] = useState(0);
        if (!isAdmin) return null;
        return value;
      }
    `),
    "Fixture",
  );

  expect(componentInvariantErrors(body)).not.toEqual([]);
});

test("TC-ADM-HOOK-MUT-02: reversed role return polarity is rejected", () => {
  const body = componentBody(
    parseFixture(`
      function Fixture() {
        const { state } = useMockStore();
        const isAdmin = state.auth.role === "admin";
        const [value] = useState(0);
        if (isAdmin) return null;
        return value;
      }
    `),
    "Fixture",
  );

  expect(componentInvariantErrors(body)).not.toEqual([]);
});

const nestedHookMutations = [
  ["conditional", "if (enabled) { useState(0); }"],
  ["loop", "while (enabled) { useState(0); }"],
  ["nested function", "function nested() { useState(0); }"],
] as const;

for (const [mutationName, mutation] of nestedHookMutations) {
  test(`TC-ADM-HOOK-MUT-03: ${mutationName} Hook is rejected`, () => {
    const body = componentBody(
      parseFixture(`
        function Fixture() {
          const { state } = useMockStore();
          const isAdmin = state.auth.role === "admin";
          const enabled = true;
          ${mutation}
          if (!isAdmin) return null;
          return null;
        }
      `),
      "Fixture",
    );

    expect(componentInvariantErrors(body)).not.toEqual([]);
  });
}

test("TC-ADM-HOOK-MUT-04: deleting the guarded data call is rejected", () => {
  const body = componentBody(
    parseFixture(`
      function Fixture() {
        const { state } = useMockStore();
        const isAdmin = state.auth.role === "admin";
        useEffect(() => {
          if (!isAdmin) return;
        }, [isAdmin]);
        if (!isAdmin) return null;
        return <main />;
      }
    `),
    "Fixture",
  );

  expect(
    guardedEffectErrors(body, [
      { callsAfterGuard: ["loadData"], dependencies: ["isAdmin"] },
    ]),
  ).not.toEqual([]);
});
