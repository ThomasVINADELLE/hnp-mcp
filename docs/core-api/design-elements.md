# Design Elements

**[← Back to Index](../INDEX.md)** | **[← Milestones](milestones.md)**

---

Design elements represent game design documents (GDD) entries like characters, items, levels, mechanics, etc.

## Table of Contents

1. [Design Element Types](#design-element-types)
2. [Design Element Entries](#design-element-entries)
3. [Linking to Work Items](#linking-to-work-items)

---

## Design Element Types

Define categories for your game design documents (Character, Item, Level, Mechanic, etc.).

### list_design_element_types

List available design element types.

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

**Example:**
```javascript
const types = await callTool('list_design_element_types', {
  projectId: 123456
});

types.items.forEach(t => {
  console.log(`${t.name} (${t.icon}, ${t.color})`);
});
// Output: Character (👤, #FF5733)
//         Item (🎒, #33FF57)
```

### create_design_element_type

Create a new design element type.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, required): Type name
- `color` (string, optional): Hex color code
- `icon` (string, optional): Icon name or emoji

**Returns:** Created type object

**Example:**
```javascript
await callTool('create_design_element_type', {
  projectId: 123456,
  name: 'Character',
  color: '#FF5733',
  icon: '👤'
});

await callTool('create_design_element_type', {
  projectId: 123456,
  name: 'Level',
  color: '#3357FF',
  icon: '🗺️'
});
```

---

## Design Element Entries

Create and manage individual design documents (GDD entries).

### list_design_elements

List design elements (GDD entries).

**Parameters:**
- `projectId` (number, optional): Project ID
- `typeId` (number, optional): Filter by element type
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

**Example:**
```javascript
// Get all character designs
const characters = await callTool('list_design_elements', {
  projectId: 123456,
  typeId: 1  // Character type
});

// Get all design elements
const all = await callTool('list_design_elements', {
  projectId: 123456
});
```

### get_design_element

Get design element details.

**Parameters:**
- `projectId` (number, optional): Project ID
- `designElementId` (number, required): Design element ID

**Returns:** Design element object

**Response Fields:**
- `designElementId`: Element identifier
- `name`: Element name
- `description`: Markdown description
- `typeId`: Design element type ID
- `createdAt`: Creation timestamp
- `updatedAt`: Last update timestamp

---

### create_design_elements

Create one or more design elements (GDD entries).

**Parameters:**
- `projectId` (number, optional): Project ID
- `items` (array, required): Array of design elements to create (1-100 items)

**Item Schema:**
- `typeId` (number, required): Design element type ID
- `name` (string, required): Element name
- `description` (string, optional): Description (supports markdown)

**Returns:** `{ items, created, failed, errors }`

**Example:**
```javascript
const result = await callTool('create_design_elements', {
  projectId: 123456,
  items: [{
    typeId: 1,  // Character type
    name: 'Main Character',
    description: `## Overview
Protagonist of the story, skilled warrior with magical abilities.

## Stats
- Health: 100
- Mana: 50
- Speed: 7

## Abilities
- **Fireball:** Ranged attack, 20 damage
- **Shield:** Temporary defense boost
- **Dash:** Quick movement ability

## Appearance
- Height: 6'2"
- Build: Athletic
- Outfit: Leather armor with blue cloak`
  }]
});

console.log(`Created ${result.created} design elements`);
```

### update_design_element

Update design element properties.

**Parameters:**
- `projectId` (number, optional): Project ID
- `designElementId` (number, required): Design element ID
- `name` (string, optional): New name
- `description` (string, optional): New description

**Returns:** Updated design element object

**Example:**
```javascript
await callTool('update_design_element', {
  projectId: 123456,
  designElementId: 789,
  description: `## Overview (Updated)
Added healing ability and adjusted stats based on playtesting.

...`
});
```

### delete_design_element

Delete a design element.

**Parameters:**
- `projectId` (number, optional): Project ID
- `designElementId` (number, required): Design element ID

**Returns:** `{ success: boolean }`

**Warning:** Permanent deletion. Work items linked to this element will have their `designElementId` set to null.

---

## Linking to Work Items

Connect implementation tasks to design documents.

### Link During Work Item Creation

```javascript
await callTool('create_work_items', {
  projectId: 123456,
  items: [{
    title: 'Implement fireball ability',
    categoryId: 'programming',
    designElementId: 789  // Main Character design element
  }]
});
```

### Link Existing Work Item

```javascript
await callTool('set_work_item_design_element', {
  projectId: 123456,
  workItemId: 12345,
  designElementId: 789
});
```

### Find Work Items by Design Element

```javascript
const workItems = await callTool('list_work_items', {
  projectId: 123456
});

const itemsForCharacter = workItems.items.filter(
  item => item.designElementId === 789
);

console.log(`${itemsForCharacter.length} tasks linked to Main Character`);
```

---

## Common Patterns

### Game Design Document Structure

```javascript
// Create types for GDD organization
const types = [
  { name: 'Character', icon: '👤', color: '#FF5733' },
  { name: 'Item', icon: '🎒', color: '#33FF57' },
  { name: 'Level', icon: '🗺️', color: '#3357FF' },
  { name: 'Mechanic', icon: '⚙️', color: '#FFD700' },
  { name: 'Quest', icon: '📜', color: '#8B4513' }
];

for (const type of types) {
  await callTool('create_design_element_type', {
    projectId: 123456,
    ...type
  });
}
```

### Character Design Template

```javascript
const characterTemplate = (name, role) => `
## Overview
${name} - ${role}

## Stats
- Health:
- Mana:
- Speed:
- Attack:
- Defense:

## Abilities
1. **Primary Ability:**
   - Description:
   - Cooldown:
   - Mana Cost:

2. **Secondary Ability:**
   - Description:
   - Cooldown:
   - Mana Cost:

3. **Ultimate:**
   - Description:
   - Cooldown:
   - Mana Cost:

## Appearance
- Height:
- Build:
- Outfit:
- Unique Features:

## Backstory
[Character lore and motivation]

## Progression
- Level 1:
- Level 10:
- Level 20:
`;

await callTool('create_design_elements', {
  projectId: 123456,
  items: [{
    typeId: 1,  // Character
    name: 'Mage Hero',
    description: characterTemplate('Mage Hero', 'DPS Caster')
  }]
});
```

### Link Design to Implementation Tasks

```javascript
// 1. Create character design
const charResult = await callTool('create_design_elements', {
  projectId: 123456,
  items: [{
    typeId: 1,
    name: 'Boss Enemy',
    description: '## Boss Design\n...'
  }]
});

const designElementId = charResult.items[0].designElementId;

// 2. Create linked implementation tasks
await callTool('create_work_items', {
  projectId: 123456,
  items: [
    {
      title: 'Model boss character',
      categoryId: 'design',
      designElementId
    },
    {
      title: 'Implement boss AI',
      categoryId: 'programming',
      designElementId
    },
    {
      title: 'Create boss abilities',
      categoryId: 'programming',
      designElementId
    }
  ]
});
```

### Design Document Index

```javascript
// Generate index of all design documents
const types = await callTool('list_design_element_types', {
  projectId: 123456
});

console.log('# Game Design Document\n');

for (const type of types.items) {
  const elements = await callTool('list_design_elements', {
    projectId: 123456,
    typeId: type.typeId
  });

  console.log(`## ${type.name} (${elements.total})\n`);

  elements.items.forEach(elem => {
    console.log(`- ${elem.name}`);
  });

  console.log('');
}
```

---

## Best Practices

### Design Element Organization

**Use Types for:**
- Major content categories (Character, Item, Level)
- System categories (Mechanic, Feature, UI)
- Workflow categories (Concept, Final, Deprecated)

**Use Elements for:**
- Individual designs (specific character, item, level)
- Detailed specifications
- Versioned iterations

### Markdown in Descriptions

Design elements support full markdown:

```markdown
## Stats Table

| Stat | Value |
|------|-------|
| HP   | 100   |
| MP   | 50    |

## Visual Reference

![Concept Art](https://example.com/concept.png)

## Implementation Notes

See \`CharacterController.cs\` for base stats configuration.
```

### Version Control for Design Docs

```javascript
// Create versioned design elements
await callTool('create_design_elements', {
  projectId: 123456,
  items: [
    {
      typeId: 1,
      name: 'Main Character v1.0',
      description: 'Initial design...'
    },
    {
      typeId: 1,
      name: 'Main Character v2.0',
      description: 'Revised based on playtesting...'
    }
  ]
});
```

---

**See Also:**
- [Work Items](work-items.md) - Linking tasks to designs
- [Common Patterns](../reference/common-patterns.md) - More GDD workflows
