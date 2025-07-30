const WHITELIST = ['mj-class', 'css-class']
const componentLessTags = [
  'mj-all',
  'mj-class',
  'mj-selector',
  'mj-html-attribute',
]

function validateTag(element, { components }) {
  const { tagName } = element

  if (componentLessTags.includes(tagName)) return null

  const Component = components[tagName]

  if (!Component) {
    return ruleError(
      `Element ${tagName} doesn't exist or is not registered`,
      element,
    )
  }

  return null
}

function errorAttr(element) {
  const { errors } = element

  if (!errors) return null

  return errors.map((error) => {
    switch (error.type) {
      case 'include': {
        const { file, partialPath } = error.params

        return ruleError(
          `mj-include fails to read file : ${file} at ${partialPath}`,
          element,
        )
      }
      default:
        return null
    }
  })
}

function formatInclude(element) {
  const { includedIn } = element
  if (!(includedIn && includedIn.length)) return ''

  const formattedIncluded = includedIn
    .slice()
    .reverse()
    .map(({ line, file }) => `line ${line} of file ${file}`)
    .join(', itself included at ')

  return `, included at ${formattedIncluded}`
}

function ruleError(message, element) {
  const { line, tagName, absoluteFilePath } = element

  return {
    line,
    message,
    tagName,
    formattedMessage: `Line ${line} of ${absoluteFilePath}${formatInclude(
      element,
    )} (${tagName}) — ${message}`,
  }
}


function validateAttribute(element, { components }) {
  const { attributes, tagName } = element

  const Component = components[tagName]

  if (!Component) {
    return null
  }

  const availableAttributes = [
    ...Object.keys(Component.allowedAttributes || {}),
    ...WHITELIST,
  ]
  const unknownAttributes = Object.keys(attributes || {}).filter(
    (attribute) => !availableAttributes.includes(attribute),
  )

  if (unknownAttributes.length === 0) {
    return null
  }

  const { attribute, illegal } = {
    attribute: unknownAttributes.length > 1 ? 'Attributes' : 'Attribute',
    illegal: unknownAttributes.length > 1 ? 'are illegal' : 'is illegal',
  }

  return ruleError(
    `${attribute} ${unknownAttributes.join(', ')} ${illegal}`,
    element,
  )
}

function validChildren(
  element,
  { components, dependencies, skipElements },
) {
  const { children, tagName } = element

  const Component = components[tagName]

  if (!Component || !children || !children.length) {
    return null
  }

  const errors = []

  for (const child of children) {
    const childTagName = child.tagName
    const ChildComponent = components[childTagName]
    const parentDependencies = dependencies[tagName] || []

    const childIsValid =
      !ChildComponent ||
      skipElements.includes(childTagName) ||
      parentDependencies.includes(childTagName) ||
      parentDependencies.some(
        (dep) => dep instanceof RegExp && dep.test(childTagName),
      )

    if (childIsValid === false) {
      const allowedDependencies = Object.keys(dependencies).filter(
        (key) =>
          dependencies[key].includes(childTagName) ||
          dependencies[key].some(
            (dep) => dep instanceof RegExp && dep.test(childTagName),
          ),
      )

      errors.push(
        ruleError(
          `${childTagName} cannot be used inside ${tagName}, only inside: ${allowedDependencies.join(
            ', ',
          )}`,
          child,
        ),
      )
    }
  }

  return errors
}

function validateType(element, { components, initializeType }) {
  const { attributes, tagName } = element

  const Component = components[tagName]

  if (!Component) {
    return null
  }

  const errors = []

  for (const [attr, value] of Object.entries(attributes || {})) {
    const attrType =
      Component.allowedAttributes && Component.allowedAttributes[attr]
    if (attrType) {
      const TypeChecker = initializeType(attrType)
      const result = new TypeChecker(value)
      if (result.isValid() === false) {
        errors.push(
          ruleError(`Attribute ${attr} ${result.getErrorMessage()}`, element),
        )
      }
    }
  }

  return errors
}

export default function MJMLValidator(element, options = {}) {
  const { children, tagName } = element
  const errors = []

  const skipElements = options.skipElements || SKIP_ELEMENTS

  if (options.dependencies == null) {
    console.warn('"dependencies" option should be provided to mjml validator')
  }

  if (!skipElements.includes(tagName)) {
    for (const rule of Object.values(rulesCollection)) {
      const ruleError = rule(element, {
        dependencies,
        skipElements,
        ...options,
      })
      if (Array.isArray(ruleError)) {
        errors.push(...ruleError)
      } else if (ruleError) {
        errors.push(ruleError)
      }
    }
  }

  if (children && children.length > 0) {
    for (const child of children) {
      errors.push(...MJMLValidator(child, options))
    }
  }

  return errors
}
